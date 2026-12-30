import { readFile } from "node:fs/promises";
import { DataPointType, type MetricData } from "@opentelemetry/sdk-metrics";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AiCall, createModerator } from "../ai";
import { breaks, fails, fakeOpenAi, KEY, moderates } from "../ai/testing";
import type { FinishedGame, Report } from "../records";
import { newMonitor } from "./testing";

afterEach(() => {
  vi.unstubAllGlobals();
});

const LANGUAGE = { language: "en" } as const;
const GAME: FinishedGame = {
  ...LANGUAGE,
  type: "game",
  id: "SECRET",
  endedAt: 1,
  rival: "friend",
  callMode: true,
  winner: "person",
  reason: "correct_guess",
  turns: 3,
};
const REPORT: Report = { ...LANGUAGE, type: "report", id: "SECRET", reportedAt: 1, reason: null, text: "SECRET" };

const CALL: AiCall = {
  job: "answer",
  model: "gpt-6-luna",
  promptVersion: "1",
  ms: 1_500,
  tokens: { input: 100, cached: 60, cacheWrites: 10, output: 5 },
  costUsd: 0.25,
  mostUsd: 2,
  result: "ok",
};

describe("the numbers", () => {
  it("of the games, the rooms and the saves start with a zero, so that the first one is a change", async () => {
    const { monitor, valueOf } = newMonitor();
    const { count } = monitor;

    count.gameStarted("simple");
    count.finished([GAME, REPORT]);
    count.roomCreated();
    count.saveLost("room");
    await monitor.stop();

    const started = ["simple", "friend"].map((rival) => valueOf("whox.games.started", { rival }));
    expect(started).toEqual([1, 0]);
    const labels = { rival: "friend", call_mode: true };
    expect(valueOf("whox.games.finished", { ...labels, reason: "correct_guess" })).toBe(1);
    expect(valueOf("whox.games.finished", { ...labels, reason: "claimed" })).toBe(0);
    expect(valueOf("whox.games.finished", { rival: "simple", call_mode: true })).toBeUndefined();
    expect([valueOf("whox.rooms.created"), valueOf("whox.rooms.joined")]).toEqual([1, 0]);
    expect(["game", "room"].map((type) => valueOf("whox.saves.lost", { type }))).toEqual([0, 1]);
  });

  it("of the AI have each token once, and the most that a call can cost when nobody knows it", async () => {
    const { monitor, valueOf } = newMonitor();

    monitor.count.aiStarts("gpt-6-luna");
    monitor.count.aiCall(CALL);
    monitor.count.aiCall({ ...CALL, result: "timeout", tokens: null, costUsd: null });
    await monitor.stop();

    const kinds = ["input", "cached", "cache_writes", "output"];
    const tokensOf = (ai_job: string) => kinds.map((kind) => valueOf("whox.ai.tokens", { ai_job, kind }));
    expect(tokensOf("answer")).toEqual([30, 60, 10, 5]);
    expect(tokensOf("playTurn")).toEqual([0, 0, 0, 0]);
    expect(valueOf("whox.ai.cost_usd", { ai_job: "answer", model: "gpt-6-luna" })).toBe(2.25);
    const callsWith = (result: string) => valueOf("whox.ai.calls", { ai_job: "answer", result });
    expect([callsWith("ok"), callsWith("timeout")]).toEqual([1, 1]);
    const failed = { service: "openai", operation: "answer", result: "failed" };
    expect(valueOf("whox.calls", failed)).toBe(1);
  });

  it("that are read before each sending don't stop the others when one fails", async () => {
    const { monitor, valueOf } = newMonitor();

    monitor.observe({ connections: () => 7, outbox: () => Promise.reject(new Error("no Redis")) });
    await monitor.stop();

    expect(valueOf("whox.connections")).toBe(7);
    expect(valueOf("whox.outbox.entries")).toBeUndefined();
    expect(valueOf("whox.memory")).toBeGreaterThan(1_000_000);
    expect(valueOf("whox.event_loop.delay")).toBeGreaterThanOrEqual(0);
  });

  it("of the memory of Redis are sent only if it tells it", async () => {
    for (const [told, sent] of [[0.25, 0.25], [null, undefined]] as const) {
      const { monitor, valueOf } = newMonitor();
      monitor.observe({ connections: () => 7, outbox: () => Promise.resolve(0), redisMemory: () => Promise.resolve(told) });
      await monitor.stop();

      expect(valueOf("whox.redis.memory_used")).toBe(sent);
      expect(valueOf("whox.connections")).toBe(7);
    }
  });

  it("don't wait for a reading that never ends", async () => {
    vi.useFakeTimers();
    const { monitor, valueOf } = newMonitor();
    monitor.observe({ connections: () => 7, outbox: () => new Promise(() => undefined) });

    await vi.advanceTimersByTimeAsync(63_000);

    expect(valueOf("whox.connections")).toBe(7);
    vi.useRealTimers();
    await monitor.stop();
  });
});

/** As Grafana calls it. A duration is three of them. */
function namesOf({ descriptor: { name, unit }, ...data }: MetricData): string[] {
  const units: Record<string, string> = { s: "_seconds", By: "_bytes" };
  const full = `${name.replaceAll(".", "_")}${units[unit] ?? ""}`;
  if (data.dataPointType === DataPointType.HISTOGRAM) return ["_bucket", "_sum", "_count"].map((end) => full + end);
  return [data.dataPointType === DataPointType.SUM ? `${full}_total` : full];
}

it("the dashboard and the alerts only use numbers that exist", async () => {
  const { monitor, numbers } = newMonitor();
  const { count } = monitor;
  count.answered("http", "/api/me", "ok", 0.1);
  count.aiCall(CALL);
  monitor.observe({ connections: () => 0, outbox: () => Promise.resolve(0), aiBudget: () => 0.5 });
  await monitor.stop();
  const names = numbers.at(-1)!.scopeMetrics.flatMap(({ metrics }) => metrics.flatMap(namesOf));

  const files = ["dashboard.json", "alerts.json"].map((name) =>
    readFile(new URL(`../../../../monitoring/${name}`, import.meta.url), "utf8"),
  );
  for (const text of await Promise.all(files)) {
    const used = [...new Set(text.match(/whox_\w+/g))];
    expect(used.length).toBeGreaterThanOrEqual(5);
    expect(used.filter((name) => !names.includes(name))).toEqual([]);
  }
});

describe("the moderator", () => {
  it("is counted by what it says, also when OpenAI doesn't answer", async () => {
    const { monitor, valueOf } = newMonitor();
    const openAi = fakeOpenAi(
      () => moderates(true),
      () => moderates(false),
      () => fails(500, "SECRET"),
    );
    vi.stubGlobal("fetch", openAi.fetch);
    const log = { error: vi.fn() };
    const check = monitor.moderator((request) => createModerator({ apiKey: KEY, log, fetch: request }));

    const said = [];
    // After the failure, it doesn't even ask for a while.
    for (const text of ["one", "two", "three", "four"]) said.push(await check(text));
    await monitor.stop();

    expect(said).toEqual([true, false, false, false]);
    expect(log.error.mock.calls).toEqual([[{ reason: "server_error" }, "OpenAI doesn't check the messages"]]);
    const texts = ["flagged", "fine", "not_checked"].map((result) => valueOf("whox.texts", { result }));
    expect(texts).toEqual([1, 1, 2]);
    const calls = ["ok", "failed"].map((result) => valueOf("whox.calls", { operation: "moderation", result }));
    expect(calls).toEqual([2, 1]);
  });

  it("hasn't checked a text when the answer stops in the middle", async () => {
    const { monitor, valueOf } = newMonitor();
    vi.stubGlobal("fetch", fakeOpenAi(breaks).fetch);
    const log = { error: vi.fn() };
    const check = monitor.moderator((request) => createModerator({ apiKey: KEY, log, fetch: request }));

    expect(await check("one")).toBe(false);
    await monitor.stop();

    expect(log.error).toHaveBeenCalledTimes(1);
    expect(valueOf("whox.texts", { result: "not_checked" })).toBe(1);
    expect(valueOf("whox.texts", { result: "fine" })).toBe(0);
  });
});
