import type { SpanExporter } from "@opentelemetry/sdk-trace";
import type { Reply } from "@whox-that/core/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newMonitor } from "./testing";

/** Sends the traces in this way, and remembers how many steps it received. */
function exporterThat(send: (done: Parameters<SpanExporter["export"]>[1]) => void) {
  let steps = 0;
  const traces: SpanExporter = {
    export(items, done) {
      steps += items.length;
      send(done);
    },
    shutdown: () => Promise.resolve(),
  };
  return { traces, received: () => steps };
}

const answer = (): Promise<Reply> => Promise.resolve({ ok: true });

afterEach(() => {
  vi.useRealTimers();
});

describe("an address that never answers", () => {
  it("doesn't fill the memory, and the server stops after 1 second", async () => {
    const { traces, received } = exporterThat(() => undefined);
    const { monitor, valueOf } = newMonitor({ traces });
    // Many kinds, because only some of each one are sent.
    for (let times = 0; times < 5_000; times++) await monitor.message!(`kind ${times % 250}`, answer);

    const start = performance.now();
    await monitor.stop();

    expect(performance.now() - start).toBeLessThan(1_500);
    // The first 512, and then a full queue.
    expect(received()).toBeLessThanOrEqual(512 + 2_048);
    // The rest arrived, with all of them.
    expect(valueOf("whox.requests", { operation: "kind 249", result: "ok" })).toBe(20);
  });
});

describe("an address that refuses", () => {
  it("is told once in the output, until it works again, and never in what is sent", async () => {
    vi.useFakeTimers();
    let isWorking = false;
    const refusal = Object.assign(new Error("SECRET at https://otlp.test"), { code: 401 });
    const { traces, received } = exporterThat((done) => done(isWorking ? { code: 0 } : { code: 1, error: refusal }));
    const { monitor, lines, records } = newMonitor({ traces });
    async function sendOne() {
      const before = received();
      await monitor.message!("act", answer);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(received()).toBe(before + 1);
    }

    await sendOne();
    await sendOne();
    const line = { level: 40, time: expect.any(Number) as number, what: "traces", reason: 401, msg: "The monitoring doesn't arrive" };
    expect(lines.map((text) => JSON.parse(text) as object)).toEqual([line]);
    isWorking = true;
    await sendOne();
    isWorking = false;
    await sendOne();

    expect(lines.map((text) => JSON.parse(text) as object)).toEqual([line, line]);
    expect(lines.join("")).not.toContain("SECRET");
    expect(records).toEqual([]);
  });
});
