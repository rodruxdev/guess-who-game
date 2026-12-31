import { execFile } from "node:child_process";
import { once } from "node:events";
import { connect, createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Browser, closeBrowsers, expectPrivate } from "./browser";
import {
  FINE,
  health,
  healthBecomes,
  killServers,
  REDIS_PORT,
  startedServer,
  startServer,
  stopped,
  WITHOUT_REDIS,
} from "./servers";

const redis = (action: "start" | "stop" | "pause" | "unpause") =>
  promisify(execFile)("docker", ["compose", action, "redis"]);

/** Accepts connections in front of Redis, but gives no answer until `answer()`. */
async function silentRedis() {
  let isSilent = true;
  const front = createServer((socket) => {
    socket.on("error", () => undefined);
    if (isSilent) socket.resume();
    else socket.pipe(connect(REDIS_PORT, "127.0.0.1")).pipe(socket);
  }).listen(0, "127.0.0.1");
  await once(front, "listening");
  const { port } = front.address() as AddressInfo;
  return { url: `redis://127.0.0.1:${port}`, connected: once(front, "connection"), answer: () => (isSilent = false) };
}

describe("the server", { timeout: 60_000 }, () => {
  beforeEach(() => redis("start"));
  afterEach(async () => {
    for (const { logs } of await killServers()) expectPrivate(logs);
  });

  it("notices when Redis stops and when it returns, and ends with 0 after SIGTERM", async () => {
    const started = await startedServer();
    const { server, output, exitCode } = started;

    await redis("stop");
    await healthBecomes(started, WITHOUT_REDIS);
    await redis("start");
    await healthBecomes(started, FINE);

    server.kill("SIGTERM");
    expect(await exitCode).toBe(0);
    expect(output.errors).toBe("");
    for (const line of output.logs.trim().split("\n")) expect(() => void JSON.parse(line)).not.toThrow();
  });

  it("starts before Redis, and can end while it waits", async () => {
    await redis("stop");
    const started = await startServer();
    const { server, exitCode } = started;
    await healthBecomes(started, WITHOUT_REDIS);

    await redis("start");
    await healthBecomes(started, FINE);
    await redis("stop");
    await healthBecomes(started, WITHOUT_REDIS);

    server.kill("SIGINT");
    expect(await exitCode).toBe(0);
  });

  it("answers fast when Redis hangs, and then ends with 0 without waiting for it", async () => {
    const started = await startedServer();

    await redis("pause");
    try {
      const open = health(started);
      await wait(300);
      const end = stopped(started);
      await wait(300);
      await expect(health(started)).rejects.toThrow();

      expect(await open).toEqual(WITHOUT_REDIS);
      expect(await end).toEqual({ code: 0, isFast: true });
    } finally {
      await redis("unpause");
    }
  });

  it("ends with 0 in the middle of a game when Redis hangs, without waiting for it", async () => {
    const started = await startedServer();
    const ana = new Browser();
    await ana.enter(started);

    await redis("pause");
    try {
      ana.socket.emit("act", { action: { type: "setCard", position: 0, down: true } });
      // By the time this answers, the server also waits for the list of pending work.
      expect(await health(started)).toEqual(WITHOUT_REDIS);

      expect(await stopped(started)).toEqual({ code: 0, isFast: true });
    } finally {
      await redis("unpause");
      closeBrowsers();
    }
  });

  it("ends with 0 while Redis doesn't answer a new connection", async () => {
    const { url, connected } = await silentRedis();
    const started = await startServer({ REDIS_URL: url });
    await connected;
    await healthBecomes(started, WITHOUT_REDIS);

    expect(await stopped(started)).toEqual({ code: 0, isFast: true });
  });

  it("leaves a new connection that Redis never answers, and makes another one", async () => {
    const { url, connected, answer } = await silentRedis();
    const started = await startServer({ REDIS_URL: url });
    await connected;
    await healthBecomes(started, WITHOUT_REDIS);
    answer();

    await healthBecomes(started, FINE);
    expect(started.output.logs).toContain("Redis doesn't answer");
  });

  it("leaves a connection without answers and makes a new one, also while it receives requests", async () => {
    const started = await startedServer();

    await redis("pause");
    try {
      const isLeft = async () => {
        await health(started);
        expect(started.output.logs).toContain('"reason":"silence"');
      };
      await vi.waitFor(isLeft, { timeout: 25_000, interval: 100 });
    } finally {
      await redis("unpause");
    }
    await healthBecomes(started, FINE);
  });

  it.each([
    ["https", "https://localhost:3000", /^__Host-guest=[^;]+; .*; Path=\/; .*; Secure$/, "max-age=31536000"],
    ["http", "http://localhost:3000", /^guest=(?!.*Secure)/, null],
  ])("has the safest cookie and headers of an address with %s", async (_how, PUBLIC_URL, cookie, onlyHttps) => {
    const { address } = await startedServer({ PUBLIC_URL });
    const newGame = { opponent: "simple", language: "en" };
    const headers = { "content-type": "application/json" };

    const response = await fetch(`${address}/api/games`, { method: "POST", headers, body: JSON.stringify(newGame) });

    expect(response.headers.get("set-cookie")).toMatch(cookie);
    expect(response.headers.get("strict-transport-security")).toBe(onlyHttps);
  });

  it("ends with 1 and names a wrong variable", async () => {
    const { output, exitCode } = await startServer({ PORT: "secret" });

    expect(await exitCode).toBe(1);
    expect(output).toEqual({ logs: "", errors: "PORT must be a number from 1 to 65535.\n" });
  });

  it("ends with 1 and one line when it can't listen, without the value", async () => {
    const wrongHost = await startServer({ HOST: "secret.invalid" });
    expect(await wrongHost.exitCode).toBe(1);
    expect(wrongHost.output.errors).toMatch(/^The server can't listen on HOST and PORT \([A-Z_]+\)\.\n$/);
    expect(wrongHost.output.logs).not.toContain("secret");

    const { port } = await startedServer();
    const busyPort = await startServer({ PORT: String(port) });
    expect(await busyPort.exitCode).toBe(1);
    expect(busyPort.output.errors).toBe("The server can't listen on HOST and PORT (EADDRINUSE).\n");
  });
});
