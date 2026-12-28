// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askRival, createScriptedRival, type Rival } from "./index";
import { BRAM, contextFor, MIRA, startedWith } from "./testing";

const LIMIT = 20_000;
const LATE = { ok: false, reason: "rival_unavailable", cause: "rival_timeout", canRetry: true };
const ABORTED = { ok: false, reason: "aborted", canRetry: false };
const state = startedWith("rival", { player: MIRA.id, rival: BRAM.id });
const move = { type: "ask", text: "Bald?" };

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});

/** Keeps the signal it got and never answers, unless a test makes it. */
function slowRival(playTurn: Rival["playTurn"] = () => new Promise(() => {})) {
  const signals: AbortSignal[] = [];
  const rival: Rival = {
    ...createScriptedRival(),
    playTurn(context) {
      signals.push(context.signal);
      return playTurn(context);
    },
  };
  return { rival, signals };
}

/** The result, or "waiting" while there is none. */
async function now(result: Promise<unknown>): Promise<unknown> {
  await vi.advanceTimersByTimeAsync(0);
  return Promise.race([result, Promise.resolve("waiting")]);
}

describe("a rival that takes too long", () => {
  it("is stopped after 20 seconds, with a result that can be retried", async () => {
    const { rival, signals } = slowRival();
    const context = contextFor(state);
    const result = askRival(rival, "playTurn", context);
    await vi.advanceTimersByTimeAsync(LIMIT - 1);
    expect(await now(result)).toBe("waiting");
    expect(signals[0]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await now(result)).toEqual(LATE);
    expect(signals[0]?.aborted).toBe(true);
    // The game itself goes on.
    expect(context.signal.aborted).toBe(false);
  });

  it("has a limit that can be changed", async () => {
    const result = askRival(slowRival().rival, "playTurn", contextFor(state), 50);
    await vi.advanceTimersByTimeAsync(50);
    expect(await now(result)).toEqual(LATE);
  });

  it("can't use a reply that it sends because it was stopped", async () => {
    const { rival } = slowRival(
      ({ signal }) => new Promise((resolve) => signal.addEventListener("abort", () => resolve(move))),
    );
    const result = askRival(rival, "playTurn", contextFor(state));
    await vi.advanceTimersByTimeAsync(LIMIT);
    expect(await now(result)).toEqual(LATE);
  });
});

describe("the end of the wait", () => {
  it("comes with the reply, and its clock ends with it", async () => {
    const { rival, signals } = slowRival(() => Promise.resolve(move));
    expect(await askRival(rival, "playTurn", contextFor(state))).toEqual({ ok: true, value: move });
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(LIMIT);
    expect(signals[0]?.aborted).toBe(false);
  });

  it("comes at once when the game is left, even if the time also runs out", async () => {
    const { rival, signals } = slowRival();
    const controller = new AbortController();
    const context = { ...contextFor(state), signal: controller.signal };
    const result = askRival(rival, "playTurn", context);
    await vi.advanceTimersByTimeAsync(LIMIT - 1);
    controller.abort();
    expect(vi.getTimerCount()).toBe(0);
    expect(signals[0]?.aborted).toBe(true);
    vi.advanceTimersByTime(LIMIT);
    expect(await result).toEqual(ABORTED);
  });

  it("is the leaving when both happen at the same moment", async () => {
    const controller = new AbortController();
    const context = { ...contextFor(state), signal: controller.signal };
    const result = askRival(slowRival().rival, "playTurn", context);
    vi.advanceTimersByTime(LIMIT);
    controller.abort();
    expect(await result).toEqual(ABORTED);
  });
});

it("the scripted rival answers long before the limit", async () => {
  const slowest = createScriptedRival({ random: () => 0.999 });
  const result = askRival(slowest, "playTurn", contextFor(state));
  await vi.advanceTimersByTimeAsync(LIMIT / 10);
  expect(await now(result)).toMatchObject({ ok: true });
});
