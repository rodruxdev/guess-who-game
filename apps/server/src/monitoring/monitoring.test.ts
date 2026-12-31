import { setTimeout as wait } from "node:timers/promises";
import type { Reply } from "@whox-that/core/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../http";
import { createMonitor } from "./index";
import type { Monitor } from "./monitoring";
import type { Part } from "./numbers";
import { newMonitor } from "./testing";

const CALLS = "whox.calls";
const REQUESTS = "whox.requests";
const OK: Reply = { ok: true };

/** With a text that nobody may see. */
const failure = () => Object.assign(new TypeError("SECRET"), { code: "BROKEN" });

/** Does some work as the call to a part of the server. */
const callTo = <Result>(monitor: Monitor, part: Part, name: string, work: () => Promise<Result>) =>
  monitor.watch(part, { [name]: work })[name]!();

/** Has a private field, so its methods only work with the real object as `this`. */
class Shelf {
  readonly name = "shelf";
  #books = 1;
  readonly corner = { count: () => Promise.resolve(this.#books) };
  add(books: number) {
    this.#books += books;
    return Promise.resolve(this.#books);
  }
  fail() {
    return Promise.reject(failure());
  }
  now() {
    return this.#books;
  }
  open(name: string) {
    return { name, read: () => Promise.resolve(`${name} ${this.#books}`) };
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe("a call", () => {
  it("gives what the work gives, and is counted with how long it took", async () => {
    const { monitor, valueOf, spans } = newMonitor();

    expect(await callTo(monitor, "redis", "load", () => Promise.resolve("game"))).toBe("game");
    await monitor.stop();

    const labels = { service: "redis", operation: "load" };
    expect(valueOf(CALLS, { ...labels, result: "ok" })).toBe(1);
    expect(valueOf(CALLS, { ...labels, result: "failed" })).toBe(0);
    expect(valueOf("whox.call.duration", labels)).toBe(1);
    // Nobody asked for it, such as the look at the pending work.
    expect(spans).toEqual([]);
  });

  it("fails with the same error, and a trace only has its type and its code", async () => {
    const { monitor, valueOf, steps } = newMonitor();
    const error = failure();

    const reply = monitor.message!("act", async () => {
      await expect(callTo(monitor, "sqlite", "keep", () => Promise.reject(error))).rejects.toBe(error);
      return { ok: false, error: { code: "server_error" } };
    });
    expect(await reply).toEqual({ ok: false, error: { code: "server_error" } });
    await monitor.stop();

    expect(valueOf(CALLS, { service: "sqlite", result: "failed" })).toBe(1);
    expect(steps()).toEqual([
      {
        name: "sqlite keep",
        inside: "socket act",
        hasFailed: true,
        attributes: { service: "sqlite", operation: "keep", result: "failed", error_type: "TypeError", error_code: "BROKEN" },
      },
      {
        name: "socket act",
        inside: null,
        hasFailed: true,
        attributes: { entrance: "socket", operation: "act", result: "server_error" },
      },
    ]);
  });
});

describe("a watched object", () => {
  it("works as before, and each call that gives a promise is counted with its path", async () => {
    const { monitor, valueOf } = newMonitor();
    const shelf = monitor.watch("redis", new Shelf());

    expect([shelf.name, await shelf.add(2), shelf.now(), await shelf.corner.count()]).toEqual(["shelf", 3, 3, 3]);
    expect(await shelf.open("one").read()).toBe("one 3");
    await expect(shelf.fail()).rejects.toThrow("SECRET");
    await monitor.stop();

    const counted = ["add", "corner.count", "open.read"].map((operation) => valueOf(CALLS, { operation, result: "ok" }));
    expect(counted).toEqual([1, 1, 1]);
    expect(valueOf(CALLS, { operation: "fail", result: "failed" })).toBe(1);
    expect(["now", "open"].map((operation) => valueOf(CALLS, { operation }))).toEqual([undefined, undefined]);
  });

  it("can also be looked at, only when a call goes well", async () => {
    const { monitor } = newMonitor();
    const [add, fail] = [vi.fn(), vi.fn()];
    const shelf = monitor.after(monitor.watch("redis", new Shelf()), { add, fail });

    expect(await shelf.add(2)).toBe(3);
    await expect(shelf.fail()).rejects.toThrow("SECRET");

    // The result, and what it received.
    expect(add.mock.calls).toEqual([[3, 2]]);
    expect(fail).not.toHaveBeenCalled();
    expect(shelf.name).toBe("shelf");
  });
});

describe("a trace", () => {
  it("goes from a request with a body to all that it calls, and to its line in the logs", async () => {
    const { monitor, valueOf, steps, records, spans } = newMonitor();
    const app = createApp({ logLevel: "info", logTo: monitor.logTo, parts: {}, openRequest: monitor.request });
    app.post("/api/rooms/:code", async () => {
      await wait(1);
      await Promise.all(["load", "save"].map((name) => callTo(monitor, "redis", name, () => wait(1))));
      return { joined: true };
    });

    const { statusCode } = await app.inject({ method: "POST", url: "/api/rooms/SECRET", payload: { nickname: "SECRET" } });
    expect(statusCode).toBe(200);
    await app.close();
    await monitor.stop();

    const operation = "/api/rooms/:code";
    expect(steps().map(({ name, inside }) => [name, inside])).toEqual([
      ["redis load", `http ${operation}`],
      ["redis save", `http ${operation}`],
      [`http ${operation}`, null],
    ]);
    expect(valueOf(REQUESTS, { entrance: "http", operation, result: "ok" })).toBe(1);
    expect(records).toHaveLength(1);
    expect(records[0]!.spanContext?.traceId).toBe(spans[0]!.spanContext().traceId);
  });

  it("has the code of the error that a request got, and /health has none", async () => {
    const { monitor, valueOf, steps } = newMonitor();
    const app = createApp({ logLevel: "silent", parts: {}, openRequest: monitor.request });
    app.get("/api/me", () => Promise.reject(failure()));

    await app.inject("/api/me");
    await app.inject("/api/SECRET");
    await app.inject({ method: "POST", url: "/api/me", headers: { origin: "https://other.test" } });
    await app.inject("/health");
    await app.close();
    await monitor.stop();

    expect(steps().map(({ attributes, hasFailed }) => [attributes.operation, attributes.result, hasFailed])).toEqual([
      ["/api/me", "server_error", true],
      ["unknown", "invalid_request", false],
      ["unknown", "invalid_request", false],
    ]);
    expect(valueOf(REQUESTS, { operation: "/api/me", result: "server_error" })).toBe(1);
    expect(valueOf(REQUESTS, { operation: "/health" })).toBeUndefined();
  });

  it("ends with its message, although something that it started goes on", async () => {
    const { monitor, steps, valueOf } = newMonitor();
    const load = () => callTo(monitor, "redis", "load", () => Promise.resolve());
    let later = Promise.resolve();

    await monitor.message!("act", async () => {
      await load();
      later = wait(5).then(load);
      return OK;
    });
    await later;
    await monitor.stop();

    expect(steps().map(({ name }) => name)).toEqual(["redis load", "socket act"]);
    expect(valueOf(CALLS, { operation: "load", result: "ok" })).toBe(2);
  });

  it("is another one for each turn of the rival", async () => {
    const { monitor, steps, spans } = newMonitor();
    const rival = monitor.watch("rival", {
      answer: () => callTo(monitor, "openai", "answer", () => Promise.resolve("Yes")),
    });

    await monitor.message!("act", async () => {
      expect(await rival.answer()).toBe("Yes");
      return OK;
    });
    await monitor.stop();

    expect(steps().map(({ name, inside }) => [name, inside])).toEqual([
      ["openai answer", "rival answer"],
      ["rival answer", null],
      ["socket act", null],
    ]);
    expect(new Set(spans.map((span) => span.spanContext().traceId)).size).toBe(2);
  });
});

describe("somebody who repeats the same request", () => {
  const seen = (all: readonly { name: string }[], wanted: string) => all.filter(({ name }) => name === wanted).length;

  it("only leaves a sample of the traces, each one complete, and the numbers count them all", async () => {
    vi.useFakeTimers({ toFake: ["performance"] });
    const { monitor, valueOf, steps } = newMonitor();
    const load = () => callTo(monitor, "redis", "load", () => Promise.resolve(OK));
    const ask = async (name: string, times: number) => {
      for (let time = 0; time < times; time++) await monitor.message!(name, load);
    };

    await ask("act", 100);
    // The others have their own place.
    await ask("watch", 1);
    expect(await monitor.message!("start", load)).toEqual(OK);
    vi.advanceTimersByTime(60_000);
    await ask("act", 1);
    await monitor.stop();

    expect(["act", "watch", "start"].map((name) => seen(steps(), `socket ${name}`))).toEqual([20 + 1, 1, 1]);
    // No step is alone, or inside of another trace.
    expect(steps().filter(({ name }) => name === "redis load").map(({ inside }) => inside)).toHaveLength(23);
    expect(steps().filter(({ name, inside }) => name === "redis load" && !inside)).toEqual([]);
    expect(valueOf(REQUESTS, { operation: "act", result: "ok" })).toBe(101);
    expect(valueOf(CALLS, { operation: "load", result: "ok" })).toBe(103);
  });

  it("still leaves what fails and what is slow, also only a sample", async () => {
    vi.useFakeTimers({ toFake: ["performance", "Date"], now: 100_000 });
    const { monitor, spans, steps } = newMonitor();
    const act = (work: () => Reply) => monitor.message!("act", () => Promise.resolve(work()));
    const fail = (): Reply => ({ ok: false, error: { code: "server_error" } });
    const beSlow = () => {
      vi.advanceTimersByTime(1_500);
      return OK;
    };
    for (let time = 0; time < 20; time++) await act(() => OK);

    await act(() => OK);
    await act(fail);
    await act(beSlow);
    for (let time = 0; time < 50; time++) await act(fail);
    await monitor.stop();

    const [failed, slow] = spans.slice(20);
    expect(steps()[20]).toMatchObject({ name: "socket act", inside: null, hasFailed: true, attributes: { result: "server_error" } });
    expect(failed!.duration).toEqual([0, 0]);
    expect(steps()[21]).toMatchObject({ hasFailed: false, attributes: { result: "ok" } });
    // It says when it started, although it was only written at the end.
    expect([slow!.startTime, slow!.duration]).toEqual([[100, 0], [1, 500_000_000]]);
    expect(spans).toHaveLength(20 + 20);
  });

  it("doesn't put a turn of the rival that doesn't fit inside of a message", async () => {
    vi.useFakeTimers({ toFake: ["performance"] });
    const { monitor, steps } = newMonitor();
    const rival = monitor.watch("rival", { answer: () => callTo(monitor, "openai", "answer", () => Promise.resolve("Yes")) });
    for (let time = 0; time < 20; time++) await rival.answer();

    await monitor.message!("act", async () => {
      await rival.answer();
      return OK;
    });
    await monitor.stop();

    expect(seen(steps(), "openai answer")).toBe(20);
    expect(steps().at(-1)).toMatchObject({ name: "socket act", inside: null });
  });

  it("only sends a sample of the same lines, and the output has them all", async () => {
    vi.useFakeTimers({ toFake: ["performance"] });
    const { monitor, lines, records } = newMonitor();
    const app = createApp({ logLevel: "info", logTo: monitor.logTo, parts: {} });
    app.get("/api/me", () => ({}));
    app.get("/api/games", () => ({}));

    for (let time = 0; time < 100; time++) await app.inject("/api/me");
    await app.inject("/api/games");
    await app.inject({ method: "POST", url: "/api/me" });
    app.log.error({ err: failure() }, "It failed");
    await app.close();
    await monitor.stop();

    expect(lines).toHaveLength(103);
    const sent = records.map(({ body }) => JSON.parse(body as string) as Record<string, unknown>);
    expect(sent.filter(({ route, status }) => route === "/api/me" && status === 200)).toHaveLength(20);
    // The ones that say something else.
    expect(sent.slice(20).map(({ msg, route, status }) => [msg, route, status])).toEqual([
      ["request", "/api/games", 200],
      ["request", "unknown", 404],
      ["It failed", undefined, undefined],
    ]);
  });
});

describe("the logs", () => {
  it("are the same lines in both places, without what says which computer it is", async () => {
    const { monitor, lines, records } = newMonitor();
    const app = createApp({ logLevel: "info", logTo: monitor.logTo, parts: {} });

    app.log.error({ err: failure() }, "It failed");
    await monitor.stop();

    const { pid, hostname, level, time, ...said } = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect([typeof pid, typeof hostname, level, typeof time]).toEqual(["number", "string", 50, "number"]);
    expect(said).toMatchObject({ msg: "It failed", err: { type: "TypeError", code: "BROKEN", message: "(hidden)" } });
    expect(lines).toHaveLength(1);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ severityText: "ERROR", severityNumber: 17 });
    expect(JSON.parse(records[0]!.body as string)).toEqual(said);
    expect(records[0]!.resource.attributes).toEqual({
      "service.name": "whox-that-server",
      "service.version": "1.2.3",
      "service.instance.id": expect.any(String) as string,
    });
  });
});

describe("without an address to send to", () => {
  it("nothing is wrapped", async () => {
    const monitor = createMonitor({ exporters: null, version: "1.2.3" });
    const shelf = new Shelf();

    expect(monitor.watch("redis", shelf)).toBe(shelf);
    expect(monitor.after(shelf, { add: () => undefined })).toBe(shelf);
    expect([monitor.request, monitor.message, monitor.logTo]).toEqual([undefined, undefined, undefined]);
    await monitor.stop();
  });
});
