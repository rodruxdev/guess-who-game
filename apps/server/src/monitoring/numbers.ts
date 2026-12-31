import { monitorEventLoopDelay } from "node:perf_hooks";
import type { Meter, MetricOptions } from "@opentelemetry/api";
import type { EndReason } from "@whox-that/core/game";
import type { AiCall } from "../ai";
import type { Entry, FinishedGame } from "../records";

/** Who does some work for the server. */
export type Part = "redis" | "sqlite" | "openai" | "rival";
/** From where people ask for something. */
export type Entrance = "http" | "socket";
type Rival = FinishedGame["rival"];

/** The limits of the groups of a duration. More groups would be more exact, but each one is another series. */
const SECONDS = [0.005, 0.02, 0.1, 0.5, 2, 10];

/** With and without call mode, which only exists between friends. The type check fails if a rival is missing. */
const CALL_MODES: Record<Rival, readonly boolean[]> = {
  simple: [false],
  ai: [false],
  friend: [false, true],
};
const RIVALS = Object.keys(CALL_MODES) as Rival[];
const REASONS = Object.keys({
  correct_guess: true,
  surrender: true,
  claimed: true,
  unknown_answers: true,
  no_discards: true,
  message_limit: true,
  abandoned: true,
} satisfies Record<EndReason, true>);

const JOBS = Object.keys({ answer: true, playTurn: true, findMismatches: true } satisfies Record<AiCall["job"], true>);

const LOOP_CHECK_MS = 20;
/** A reading that takes longer has failed. Without this, one that hangs would hold back all the numbers. */
const READING_MS = 2_000;

/** Some services charge each command, so Redis is asked only this often. The same value is sent meanwhile. */
const ASK_REDIS_MS = 5 * 60_000;

/** A value that doesn't change fast. After a failure, it asks again the next time. */
function slowly<Value>(read: () => Value | Promise<Value>): () => Promise<Value> {
  let last: { readonly value: Value; readonly at: number } | undefined;
  return async () => {
    if (!last || performance.now() - last.at >= ASK_REDIS_MS) last = { value: await read(), at: performance.now() };
    return last.value;
  };
}

async function inTime<Value>(reading: Value | Promise<Value>): Promise<Value> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("The reading takes too long")), READING_MS);
  });
  return Promise.race([reading, late]).finally(() => clearTimeout(timer));
}

/** What is read once a minute, right before it is sent. If a reading fails, the others are sent. */
export interface Readings {
  readonly connections: () => number;
  /** How many entries wait for SQLite. */
  readonly outbox: () => Promise<number>;
  /** The used part of the memory of Redis, from 0 to 1. Null if nobody knows it. */
  readonly redisMemory?: () => Promise<number | null>;
  /** How much of today's money for the AI is spent, from 0 to 1. */
  readonly aiBudget?: () => number | Promise<number>;
}

/**
 * All the numbers that the server sends. Grafana shows their names with "_" and with the unit at the end, such
 * as `whox_call_duration_seconds`, and adds `_total` to what only grows.
 *
 * Each combination of labels is a series, and the free plan has 10,000. So a label only has values from a short
 * list of ours: never an id, a code, a name, a text or an address.
 */
export function createNumbers(meter: Meter) {
  const counter = (name: string, description: string) => meter.createCounter(name, { description });
  const seconds = (name: string, description: string) =>
    meter.createHistogram(name, { description, unit: "s", advice: { explicitBucketBoundaries: SECONDS } });

  // entrance, operation (a route or a message), result ("ok" or the code of an error)
  const requests = counter("whox.requests", "Requests and socket messages that got an answer");
  // entrance, operation
  const requestSeconds = seconds("whox.request.duration", "How long the answers take");
  // rival
  const started = counter("whox.games.started", "Games that started");
  // rival, reason, call_mode
  const finished = counter("whox.games.finished", "Games that finished after they started");
  const created = counter("whox.rooms.created", "Rooms that somebody created");
  const joined = counter("whox.rooms.joined", "Times that somebody joined a room");
  // type ("game" or "room")
  const lost = counter("whox.saves.lost", "Saves that started again because another one came first");
  // service, operation, result ("ok" or "failed")
  const calls = counter("whox.calls", "Calls to Redis, SQLite, OpenAI and the rival");
  // service, operation
  const callSeconds = seconds("whox.call.duration", "How long those calls take");
  // ai_job, model, result
  const aiCalls = counter("whox.ai.calls", "Calls to the AI that plays");
  // ai_job, model, kind
  const aiTokens = counter("whox.ai.tokens", "Tokens that OpenAI charged");
  // ai_job, model
  const aiCost = counter("whox.ai.cost_usd", "Dollars that the AI cost, or the most that they can be");

  // Grafana only sees changes. Without these zeros, the first game after each start wouldn't count.
  for (const rival of RIVALS) {
    started.add(0, { rival });
    for (const call_mode of CALL_MODES[rival]) {
      for (const reason of REASONS) finished.add(0, { rival, reason, call_mode });
    }
  }
  for (const each of [created, joined]) each.add(0);
  for (const type of ["game", "room"]) lost.add(0, { type });

  function called(service: Part, operation: string, result: "ok" | "failed", took: number): void {
    const labels = { service, operation };
    // For the same reason, but only of the calls that exist.
    calls.add(0, { ...labels, result: "failed" });
    calls.add(1, { ...labels, result });
    callSeconds.record(took, labels);
  }

  function gauge(name: string, options: MetricOptions, read: () => number | null | Promise<number | null>): void {
    meter.createObservableGauge(name, options).addCallback(async (result) => {
      const value = await inTime(read());
      if (value !== null) result.observe(value);
    });
  }

  return {
    called,
    answered(entrance: Entrance, operation: string, result: string, took: number): void {
      const labels = { entrance, operation };
      requests.add(0, { ...labels, result: "server_error" });
      requests.add(1, { ...labels, result });
      requestSeconds.record(took, labels);
    },
    gameStarted: (rival: Rival) => started.add(1, { rival }),
    /** The reports are also entries, and they aren't counted. */
    finished(entries: readonly Entry[]): void {
      for (const entry of entries) {
        if (entry.type !== "game") continue;
        finished.add(1, { rival: entry.rival, reason: entry.reason, call_mode: entry.callMode });
      }
    },
    roomCreated: () => created.add(1),
    roomJoined: () => joined.add(1),
    saveLost: (type: "game" | "room") => lost.add(1, { type }),
    /** Once, if the AI can play. For the same reason as the zeros above. */
    aiStarts(model: string): void {
      for (const ai_job of JOBS) {
        const labels = { ai_job, model };
        aiCalls.add(0, { ...labels, result: "ok" });
        aiCost.add(0, labels);
        for (const kind of ["input", "cached", "cache_writes", "output"]) aiTokens.add(0, { ...labels, kind });
      }
    },
    /** One request of the AI that plays. "job" is already the name of something else in Grafana. */
    aiCall({ job, model, result, ms, tokens, costUsd, mostUsd }: AiCall): void {
      const labels = { ai_job: job, model };
      called("openai", job, result === "ok" ? "ok" : "failed", ms / 1_000);
      aiCalls.add(1, { ...labels, result });
      aiCost.add(costUsd ?? mostUsd, labels);
      if (!tokens) return;
      const { input, cached, cacheWrites: cache_writes, output } = tokens;
      // So the sum of all of them is right.
      const kinds = { input: input - cached - cache_writes, cached, cache_writes, output };
      for (const [kind, count] of Object.entries(kinds)) aiTokens.add(count, { ...labels, kind });
    },

    /** Once, when the server has everything. */
    observe: ({ connections, outbox, redisMemory, aiBudget }: Readings): void => {
      gauge("whox.connections", { description: "Connections that are open now" }, connections);
      gauge("whox.outbox.entries", { description: "Entries that wait for SQLite. Every server sees the same ones." }, slowly(outbox));
      gauge("whox.memory", { description: "Memory of the process", unit: "By" }, () => process.memoryUsage.rss());
      if (redisMemory) {
        gauge("whox.redis.memory_used", { description: "Used part of the memory of Redis, from 0 to 1" }, slowly(redisMemory));
      }
      if (aiBudget) gauge("whox.ai.budget_used", { description: "Spent part of today's money, from 0 to 1" }, slowly(aiBudget));

      // It measures the time between two checks, so without any delay it is the time that we choose here.
      const loop = monitorEventLoopDelay({ resolution: LOOP_CHECK_MS });
      loop.enable();
      const description = "The longest time in the last minute when the server couldn't do anything else";
      gauge("whox.event_loop.delay", { description, unit: "s" }, () => {
        const longest = loop.max / 1e9 - LOOP_CHECK_MS / 1_000;
        loop.reset();
        return Math.max(0, longest);
      });
    },
  };
}

export type Numbers = ReturnType<typeof createNumbers>;
