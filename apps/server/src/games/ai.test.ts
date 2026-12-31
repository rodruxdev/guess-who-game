import type { GameMessage } from "@whox-that/core/protocol";
import type { Rival, RivalContext } from "@whox-that/core/rival";
import { CAST, createSeededRandom } from "@whox-that/core/rival/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FinishedGame } from "../records";
import type { NewAi } from "./ai";
import type { GamesOptions } from "./games";
import {
  aiLike,
  CALL,
  expectNoLeak,
  instantRival,
  MemoryBudget,
  MemoryStore,
  newGames,
  nextAction,
  seen,
  startedGame,
} from "./testing";

const ANA = "ana";
const OK = { ok: true };
const NOT_AVAILABLE = { ok: false, error: { code: "not_available" } };
const ASK = { type: "ask", text: "Is it female?" } as const;
const MOVE = { type: "setCard", position: 0, down: true } as const;
const STOPPED = { type: "ai", hasStopped: true, isResting: false };
const PLAYING = { type: "ai", hasStopped: false, isResting: false };
const RESTING = { type: "ai", hasStopped: true, isResting: true };
const HOUR = 60 * 60_000;
const COUNTED_IN = ["ai:trial:ana", "ai:trials:2001-01-01:home"];
const allNames = CAST.map(({ name }) => name).join(", ");

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Enough for the three tries, if they fail at once. */
const allTries = () => vi.advanceTimersByTimeAsync(5_000);

function start(options: Partial<GamesOptions> = {}, store = new MemoryStore(), budget = new MemoryBudget()) {
  return { store, budget, ...newGames({ store, budget, ...options }) };
}

const breaks = () => Promise.reject(new Error(allNames));
/** An AI that never answers the person, until it is repaired. */
function brokenAi() {
  const answer = vi.fn<Rival["answer"]>(breaks);
  return { answer, ai: aiLike({ ...instantRival(), answer }) };
}

/** A game where the person has asked something and the AI has stopped. */
async function stoppedGame(options: Partial<GamesOptions> = {}) {
  const broken = brokenAi();
  const server = start({ ai: broken.ai, ...options });
  const id = await startedGame(server.games, ANA, "player", "ai", COUNTED_IN);
  expect(await server.games.act(ANA, id, ASK)).toEqual(OK);
  await allTries();
  return { ...broken, ...server, id };
}

const finished = (store: MemoryStore) => store.outbox.filter((entry): entry is FinishedGame => entry.type === "game");

describe("a complete game against the AI", () => {
  it.each([1, 2, 3])("has its numbers, and nobody learns its character before the end (seed %i)", async (seed) => {
    const random = createSeededRandom(seed);
    const { games, store, budget, logs } = start({ random, ai: aiLike(instantRival(seed)) });
    const id = await games.start(ANA, { language: "en", opponent: "ai" });
    const received: GameMessage[] = [await seen(games, ANA, id)];

    while (received.at(-1)!.view.phase !== "ended") {
      expect(await games.act(ANA, id, nextAction(received.at(-1)!, random))).toEqual(OK);
      await vi.advanceTimersByTimeAsync(0);
      received.push(await seen(games, ANA, id));
    }

    expectNoLeak(received);
    expect(received.map(({ rival }) => rival)).toEqual(received.map(() => PLAYING));
    const { ai, mismatches } = (await store.load(id))!;
    expect(mismatches).not.toBeNull();
    // The check after the end is another call.
    const calls = ai!.calls - 1;
    expect(calls).toBeGreaterThan(1);
    const numbers = { model: "test", promptVersion: "1", calls, failures: 0, cost: calls * 250_000 };
    expect(finished(store)).toMatchObject([
      {
        id,
        rival: "ai",
        ai: { ...numbers, inputTokens: calls * 100, outputTokens: calls * 10, simpleTookOver: false },
      },
    ]);
    expect(budget.total).toBe(ai!.cost);
    expect(logs).toEqual([]);
  });

  it.each([
    [0, "answers"],
    [1, "asks"],
    [2, "reads an answer"],
  ])("goes on with the simple rival when the AI stops after %i jobs, when it %s", async (works) => {
    const random = createSeededRandom(4);
    const healthy = instantRival(4);
    let jobs = 0;
    const job = (name: keyof Rival) => (context: RivalContext) => (jobs++ < works ? healthy[name](context) : breaks());
    const ai = aiLike({ answer: job("answer"), playTurn: job("playTurn"), findMismatches: job("findMismatches") });
    const { games, store, budget, logs } = start({ random, ai });
    const id = await startedGame(games, ANA, "player", "ai");
    const { secret } = (await store.load(id))!.state.sides.rival;
    const received: GameMessage[] = [await seen(games, ANA, id)];

    while (received.at(-1)!.view.phase !== "ended") {
      const last = received.at(-1)!;
      const isStopped = last.rival.type === "ai" && last.rival.hasStopped;
      const reply = isStopped ? games.chooseRival(ANA, id, "simple") : games.act(ANA, id, nextAction(last, random));
      expect(await reply).toEqual(OK);
      await allTries();
      received.push(await seen(games, ANA, id));
    }

    expectNoLeak(received);
    expect(received.filter(({ rival }) => rival.type === "ai" && rival.hasStopped)).toHaveLength(1);
    expect(received.at(-1)).toMatchObject({ rival: { type: "simple" }, summary: { secrets: { rival: secret } } });
    const cost = works * 250_000 + 3 * 500_000;
    expect(finished(store)).toMatchObject([
      { id, rival: "ai", ai: { calls: works + 3, failures: 3, cost, simpleTookOver: true } },
    ]);
    expect(budget.total).toBe(cost);
    for (const { name } of CAST) expect(JSON.stringify(logs)).not.toContain(name);
  });
});

it("the AI knows whose game it plays, in each try", async () => {
  const newAi = vi.fn(brokenAi().ai);
  const { games } = start({ ai: newAi });
  for (const person of [ANA, "ben"]) {
    const id = await startedGame(games, person, "player", "ai");
    expect(await games.act(person, id, ASK)).toEqual(OK);
    await allTries();
  }

  expect(newAi.mock.calls.map(([, personId]) => personId)).toEqual([ANA, ANA, ANA, "ben", "ben", "ben"]);
});

describe("a text with an email, a phone number, a link or a name of a social network", () => {
  const WRITE_TO_ME = "Is it old? Write to ana@example.com";
  const REFUSED = { ok: false, error: { code: "contact_details" } };

  it.each([
    ["a question", "player", { type: "ask", text: WRITE_TO_ME }],
    ["an answer", "rival", { type: "answer", text: "Yes, call 5512345678" }],
    ["a request for a clearer question", "rival", { type: "askToClarify", text: "See www.example.org" }],
    ["a request for a better answer", "player", { type: "requestBetter", text: "Tell @ana" }],
  ] as const)("is refused in %s: nobody reads it, and nothing changes", async (_what, first, action) => {
    const newAi = vi.fn(aiLike(instantRival()));
    const { games, store, logs } = start({ ai: newAi });
    const id = await startedGame(games, ANA, first, "ai");
    if (action.type === "requestBetter") expect(await games.act(ANA, id, ASK)).toEqual(OK);
    await allTries();
    const before = await store.load(id);
    const tries = newAi.mock.calls.length;

    expect(await games.act(ANA, id, action)).toEqual(REFUSED);
    await allTries();

    // Not even its version, or how many messages there are.
    expect(await store.load(id)).toEqual(before);
    expect(newAi).toHaveBeenCalledTimes(tries);
    expect(logs).toEqual([]);
    // The same without that part goes on.
    expect(await games.act(ANA, id, { ...action, text: "Is it old?" })).toEqual(OK);
  });

  it("is refused before the rules look at it", async () => {
    const { games } = start({ ai: aiLike(instantRival()) });
    const id = await games.start(ANA, { language: "en", opponent: "ai" });

    expect(await games.act(ANA, id, { type: "ask", text: WRITE_TO_ME })).toEqual(REFUSED);
    expect(await games.act(ANA, id, ASK)).toMatchObject({ error: { rejection: { code: "wrong_phase" } } });
  });

  it("isn't refused by the simple rival, also when it has taken the place of the AI", async () => {
    const { games } = start();
    const simple = await startedGame(games, ANA, "player");
    expect(await games.act(ANA, simple, { type: "ask", text: WRITE_TO_ME })).toEqual(OK);

    const { games: withAi, id } = await stoppedGame();
    expect(await withAi.chooseRival(ANA, id, "simple")).toEqual(OK);
    await allTries();
    expect(await withAi.act(ANA, id, { type: "requestBetter", text: WRITE_TO_ME })).toEqual(OK);
  });
});

describe("an AI that fails 3 times", () => {
  it("stops until the person chooses, whatever they do meanwhile", async () => {
    const { games, store, budget, logs, answer, id } = await stoppedGame();
    const stopped = { rival: STOPPED, rivalTyping: false, view: { phase: "answering", history: [{ text: ASK.text }] } };
    expect(await seen(games, ANA, id)).toMatchObject(stopped);

    expect(await games.act(ANA, id, MOVE)).toEqual(OK);
    expect(await games.watch(ANA, id)).toEqual(OK);
    await allTries();

    expect(await seen(games, ANA, id)).toMatchObject(stopped);
    expect(answer).toHaveBeenCalledTimes(3);
    // Nobody knows the cost of these calls, so they count as the most that they can cost.
    const numbers = { calls: 3, failures: 3, inputTokens: 0, outputTokens: 0, cost: 1_500_000 };
    expect((await store.load(id))!.ai).toEqual({ model: "test", promptVersion: "1", ...numbers });
    expect(budget.total).toBe(1_500_000);
    const failure = { gameId: id, reason: "rival_threw", calls: ["no_connection"], message: "The rival failed" };
    expect(logs).toEqual([failure, failure, failure]);
  });

  it("has 3 new tries when the person asks it again", async () => {
    const { games, answer, id } = await stoppedGame();

    expect(await games.chooseRival(ANA, id, "tryAgain")).toEqual(OK);
    expect(await seen(games, ANA, id)).toMatchObject({ rival: PLAYING });
    await allTries();
    expect(answer).toHaveBeenCalledTimes(6);
    expect(await seen(games, ANA, id)).toMatchObject({ rival: STOPPED });

    answer.mockResolvedValue({ type: "answer", text: "Yes" });
    expect(await games.chooseRival(ANA, id, "tryAgain")).toEqual(OK);
    await allTries();
    const message = await seen(games, ANA, id);
    expect(message).toMatchObject({ rival: PLAYING, view: { phase: "reviewing", history: [{ answers: ["Yes"] }] } });
  });

  it("gives the person 24 hours, which start again with their choice", async () => {
    const { games, id } = await stoppedGame();
    await vi.advanceTimersByTimeAsync(23 * HOUR);
    expect(await games.chooseRival(ANA, id, "tryAgain")).toEqual(OK);

    await vi.advanceTimersByTimeAsync(24 * HOUR - 60_000);
    games.run();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await games.unfinishedGameOf(ANA)).toBe(id);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(await seen(games, ANA, id)).toMatchObject({ summary: { result: { winner: null, reason: "abandoned" } } });
    await games.stop();
  });

  it("doesn't leave its turns without lowering a card to the simple rival", async () => {
    const { games, store, id } = await stoppedGame();
    const { version, ...game } = (await store.load(id))!;
    const idle = { ...game, version: version + 1, state: { ...game.state, aiIdleTurns: 2 } };
    expect(await store.save(idle, { deleteAt: Date.now() + HOUR, work: {} })).toBe(true);

    expect(await games.chooseRival(ANA, id, "simple")).toEqual(OK);

    expect((await store.load(id))!.state.aiIdleTurns).toBe(0);
  });

  it("only lets the person of the game choose, and only then", async () => {
    const { games, id } = await stoppedGame();
    expect(await games.chooseRival("eve", id, "simple")).toEqual({ ok: false, error: { code: "game_not_found" } });
    expect(await games.chooseRival(ANA, id, "simple")).toEqual(OK);
    for (const choice of ["simple", "tryAgain"] as const) {
      expect(await games.chooseRival(ANA, id, choice)).toEqual(NOT_AVAILABLE);
    }

    const ended = await stoppedGame();
    expect(await ended.games.leave(ANA, ended.id)).toEqual(OK);
    expect(await ended.games.chooseRival(ANA, ended.id, "simple")).toEqual(NOT_AVAILABLE);
    await allTries();
    expect(ended.answer).toHaveBeenCalledTimes(3);
  });

  it("after the end isn't asked again, and the line of the game has the numbers from before", async () => {
    const findMismatches = vi.fn(breaks);
    const giveBack = vi.fn(() => Promise.resolve());
    const { games, store } = start({ ai: aiLike({ ...instantRival(), findMismatches }), giveBack });
    const id = await startedGame(games, ANA, "player", "ai", COUNTED_IN);
    await games.act(ANA, id, ASK);
    await allTries();

    expect(await games.leave(ANA, id)).toEqual(OK);
    await allTries();
    expect(await games.watch(ANA, id)).toEqual(OK);
    await allTries();

    expect(findMismatches).toHaveBeenCalledTimes(3);
    expect(await store.load(id)).toMatchObject({ mismatches: [], ai: { calls: 4 }, rival: PLAYING });
    expect(finished(store)).toMatchObject([{ id, ai: { calls: 1, failures: 0 } }]);
    // They could play it until the end, so it counts.
    expect(giveBack).not.toHaveBeenCalled();
  });
});

describe("a game that counts as one of the person", () => {
  it.each(["simple", "tryAgain"] as const)("is given back once when the AI stops, also if they choose %s", async (choice) => {
    const giveBack = vi.fn(() => Promise.resolve());
    const { games, answer, id } = await stoppedGame({ giveBack });
    expect(giveBack.mock.calls).toEqual([[COUNTED_IN]]);

    expect(await games.chooseRival(ANA, id, choice)).toEqual(OK);
    await allTries();

    // With "tryAgain", it has stopped again.
    expect(answer).toHaveBeenCalledTimes(choice === "simple" ? 3 : 6);
    expect(await games.leave(ANA, id)).toEqual(OK);
    expect(giveBack).toHaveBeenCalledOnce();
  });

  /** What goes wrong in each try, with the result of its last call. */
  const failsWith = (...results: readonly string[]): NewAi => {
    let tries = 0;
    return ({ onCall }) => ({
      ...instantRival(),
      answer() {
        onCall({ ...CALL, result: "named_character" });
        onCall({ ...CALL, result: results[tries++]! });
        return breaks();
      },
    });
  };

  it.each([
    ["isn't given back when the AI ends by naming its character, because they can ask for it", ["timeout", "timeout", "named_character"], 0],
    ["is given back when it ends in another way", ["named_character", "named_character", "timeout"], 1],
  ])("%s", async (_what, results, times) => {
    const giveBack = vi.fn(() => Promise.resolve());
    const { games, store, logs } = start({ ai: failsWith(...results), giveBack });
    const id = await startedGame(games, ANA, "player", "ai", COUNTED_IN);
    await games.act(ANA, id, ASK);
    await allTries();

    expect(await seen(games, ANA, id)).toMatchObject({ rival: STOPPED });
    expect(logs).toHaveLength(3);
    expect(giveBack).toHaveBeenCalledTimes(times);
    expect((await store.load(id))!.countedIn).toEqual(times === 0 ? COUNTED_IN : []);
    expect(await games.chooseRival(ANA, id, "simple")).toEqual(OK);
    await allTries();
    expect(await games.leave(ANA, id)).toEqual(OK);
    expect(giveBack).toHaveBeenCalledTimes(times);
  });

  it("is given back once when two servers see that the AI has stopped", async () => {
    const giveBack = vi.fn(() => Promise.resolve());
    const { games: first, store } = start({ ai: null, giveBack });
    const { games: second } = start({ ai: null, giveBack }, store);
    const id = await startedGame(first, ANA, "player", "ai", COUNTED_IN);
    await vi.advanceTimersByTimeAsync(0);
    // The first server saves the question, and then waits before it saves that the AI has stopped.
    let saves = 0;
    let goOn = () => {};
    store.beforeSave = () => {
      saves += 1;
      return saves === 2 ? new Promise<void>((resolve) => (goOn = resolve)) : Promise.resolve();
    };
    expect(await first.act(ANA, id, ASK)).toEqual(OK);

    store.work.set(`rival:${id}`, Date.now());
    second.run();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await seen(second, ANA, id)).toMatchObject({ rival: RESTING });
    expect(giveBack.mock.calls).toEqual([[COUNTED_IN]]);
    goOn();
    await vi.advanceTimersByTimeAsync(0);

    expect(saves).toBe(3);
    expect(giveBack).toHaveBeenCalledOnce();
    await second.stop();
  });

  it("goes on when it can't be given back, and the log says it without saying whose it is", async () => {
    const { games, logs, id } = await stoppedGame({ giveBack: () => Promise.reject(new Error(COUNTED_IN.join())) });

    expect(await seen(games, ANA, id)).toMatchObject({ rival: STOPPED });
    expect(logs).toContainEqual({ err: expect.any(Error) as Error, message: "An AI game wasn't given back" });
    expect(await games.chooseRival(ANA, id, "simple")).toEqual(OK);
    await allTries();
    expect(await seen(games, ANA, id)).toMatchObject({ rival: { type: "simple" }, view: { phase: "reviewing" } });
  });

  it.each([
    ["the store fails", () => Promise.reject(new Error("no"))],
    ["other games always come first", () => Promise.resolve(false)],
  ])("is given back when it can't start because %s", async (_why, create) => {
    const giveBack = vi.fn(() => Promise.resolve());
    const { games, store } = start({ ai: aiLike(instantRival()), giveBack });
    store.create = create;

    await expect(games.start(ANA, { language: "en", opponent: "ai", countedIn: COUNTED_IN })).rejects.toThrow();

    expect(giveBack.mock.calls).toEqual([[COUNTED_IN]]);
  });
});

describe("the calls of a turn that isn't used", () => {
  /** An AI that answers nothing until it is stopped, as OpenAI when we cut the connection. */
  const slow: NewAi = ({ reserve, onCall }) => ({
    ...instantRival(),
    async answer({ signal }) {
      await reserve([CALL.mostUsd]);
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          onCall({ ...CALL, tokens: null, costUsd: null, result: "aborted" });
          reject(new Error(allNames));
        });
      });
    },
  });

  it("are counted once when the person leaves", async () => {
    const { games, store, budget } = start({ ai: slow });
    const id = await startedGame(games, ANA, "player", "ai");
    await games.act(ANA, id, ASK);

    expect(await games.leave(ANA, id)).toEqual(OK);
    await allTries();

    expect(await store.load(id)).toMatchObject({ mismatches: [], ai: { calls: 1, failures: 1, cost: 500_000 } });
    expect(budget.total).toBe(500_000);
  });

  it("are counted by each server when the first one stops", async () => {
    const { games: old, store, budget } = start({ ai: slow });
    const { games: next } = start({ ai: aiLike(instantRival()) }, store, budget);
    next.run();
    const id = await startedGame(old, ANA, "player", "ai");
    await old.act(ANA, id, ASK);
    // Until it has called the AI, there is nothing to count.
    await vi.advanceTimersByTimeAsync(0);

    await old.stop();
    await vi.advanceTimersByTimeAsync(1_000);

    expect(await seen(next, ANA, id)).toMatchObject({ rival: PLAYING, view: { phase: "reviewing" } });
    expect((await store.load(id))!.ai).toMatchObject({ calls: 2, failures: 1, cost: 750_000 });
    expect(budget.total).toBe(750_000);
    await next.stop();
  });

  it("are counted when they end after another server has played", async () => {
    let answerLate = () => {};
    const late: NewAi = ({ reserve, onCall }) => ({
      ...instantRival(),
      async answer() {
        await reserve([CALL.mostUsd]);
        return new Promise((resolve) => {
          answerLate = () => {
            onCall(CALL);
            resolve({ type: "answer", text: "From the first" });
          };
        });
      },
    });
    const { games: dead, store, budget } = start({ ai: late });
    const answer = () => Promise.resolve({ type: "answer", text: "From the second" });
    const { games: alive } = start({ ai: aiLike({ ...instantRival(), answer }) }, store, budget);
    const id = await startedGame(dead, ANA, "player", "ai");
    await dead.act(ANA, id, ASK);
    await vi.advanceTimersByTimeAsync(0);
    // Its clock stops, so it also misses the time limit of its AI.
    vi.clearAllTimers();
    alive.run();
    await vi.advanceTimersByTimeAsync(27_000);
    // The one of the second server, and the reserve of the first one.
    expect(budget.total).toBe(250_000 + 500_000);

    answerLate();
    await vi.advanceTimersByTimeAsync(0);

    const message = await seen(alive, ANA, id);
    expect(message.view).toMatchObject({ phase: "reviewing", history: [{ answers: ["From the second"] }] });
    expect((await store.load(id))!.ai).toMatchObject({ calls: 2, failures: 0, cost: 500_000 });
    expect(budget.total).toBe(500_000);
    await alive.stop();
  });
});

describe("the budget of the day", () => {
  /** A try costs a quarter of a dollar, and reserves a half. */
  const aiLimits = { newGames: 1_000_000, calls: 2_000_000 };

  it("lets new games have the AI until its limit", async () => {
    const { games, budget } = start({ ai: aiLike(instantRival()), aiLimits });

    for (const [total, why] of [
      [0, null],
      [999_999, null],
      [1_000_000, "ai_budget_spent"],
      [5_000_000, "ai_budget_spent"],
    ] as const) {
      budget.total = total;
      expect(await games.whyNoAi()).toBe(why);
    }

    budget.spent = () => Promise.reject(new Error("no"));
    await expect(games.whyNoAi()).rejects.toThrow();
    expect(await start({ ai: null }).games.whyNoAi()).toBe("not_available");
  });

  it("lets the games that have started go on until twice the limit, and then the AI stops", async () => {
    const { games, store, budget, logs } = start({ ai: aiLike(instantRival()), aiLimits });
    const id = await startedGame(games, ANA, "player", "ai");
    // Exactly the money of one more try.
    budget.total = 1_500_000;
    await games.act(ANA, id, ASK);
    await vi.advanceTimersByTimeAsync(0);
    expect(await seen(games, ANA, id)).toMatchObject({ rival: PLAYING, view: { phase: "reviewing" } });
    expect(budget.total).toBe(1_750_000);

    expect(await games.act(ANA, id, { type: "endTurn" })).toEqual(OK);
    await allTries();

    expect(await seen(games, ANA, id)).toMatchObject({ rival: RESTING, rivalTyping: false, view: { phase: "asking" } });
    expect((await store.load(id))!.ai).toMatchObject({ calls: 1, cost: 250_000 });
    expect(budget.total).toBe(1_750_000);
    const warning = { level: "warn", spentUsd: 1.75, limitUsd: 2, percent: 87 };
    expect(logs).toEqual([
      // Once for the 3 tries.
      { ...warning, message: "The AI couldn't play: this try would go over the second limit of today" },
      { gameId: id, reason: "ai_budget_spent", message: "The AI can't play" },
    ]);

    // The next day, one more call leaves too little, so the AI doesn't check the answers after the end.
    budget.total = 1_500_000;
    expect(await games.chooseRival(ANA, id, "tryAgain")).toEqual(OK);
    await vi.advanceTimersByTimeAsync(0);
    expect((await seen(games, ANA, id)).view.history).toHaveLength(2);
    expect(await games.leave(ANA, id)).toEqual(OK);
    await allTries();
    expect(await store.load(id)).toMatchObject({ mismatches: [], ai: { calls: 2 } });
  });

  it("never goes over that, however many games ask at the same moment", async () => {
    let answerAll = () => {};
    const isTime = new Promise<void>((resolve) => (answerAll = resolve));
    const answer = vi.fn(() => isTime.then(() => ({ type: "answer", text: "Yes" })));
    const { games, budget, store } = start({ ai: aiLike({ ...instantRival(), answer }), aiLimits });
    const people = Array.from({ length: 20 }, (_, index) => `person-${index}`);
    const ids = await Promise.all(people.map((person) => startedGame(games, person, "player", "ai")));
    budget.total = 0;
    budget.highest = 0;

    await Promise.all(ids.map((id, index) => games.act(people[index]!, id, ASK)));
    await vi.advanceTimersByTimeAsync(0);
    expect(answer).toHaveBeenCalledTimes(4);
    expect(budget.total).toBe(aiLimits.calls);
    // So no new game starts meanwhile.
    expect(await games.whyNoAi()).toBe("ai_budget_spent");
    answerAll();
    await allTries();

    expect(budget.highest).toBe(aiLimits.calls);
    const saved = await Promise.all(ids.map((id) => store.load(id)));
    // The numbers of a game have what it cost, and not its reserve.
    const costs = saved.flatMap((game) => game!.ai?.cost ?? []);
    expect(new Set(costs)).toEqual(new Set([250_000]));
    expect(budget.total).toBe(costs.length * 250_000);
    // Some of the others play later, with what the first ones give back.
    expect(costs.length).toBeGreaterThan(4);
    expect(saved.filter((game) => game!.rival.type === "ai" && game!.rival.hasStopped)).toHaveLength(20 - costs.length);
  });

  it("keeps the reserve of a server that dies", async () => {
    const { games: dead, budget } = start({ ai: aiLike({ ...instantRival(), answer: () => new Promise(() => undefined) }) });
    const id = await startedGame(dead, ANA, "player", "ai");
    const before = budget.total;
    await dead.act(ANA, id, ASK);
    await vi.advanceTimersByTimeAsync(0);

    vi.clearAllTimers();
    await vi.advanceTimersByTimeAsync(HOUR);

    expect(budget.total).toBe(before + 500_000);
  });

  it("is checked again before each try", async () => {
    const { store, answer, id } = await stoppedGame({ aiLimits: { newGames: 1, calls: 999_999 } });

    expect(answer).toHaveBeenCalledOnce();
    expect(await store.load(id)).toMatchObject({ rival: RESTING, ai: { calls: 1 } });
  });

  it("must be known: without it nobody calls the AI, and the turn waits", async () => {
    const answer = vi.fn(() => Promise.resolve({ type: "answer", text: "Yes" }));
    const { games, budget, logs } = start({ ai: aiLike({ ...instantRival(), answer }) });
    games.run();
    const id = await startedGame(games, ANA, "player", "ai");
    const { reserve } = budget;
    budget.reserve = () => Promise.reject(new Error("no"));
    await games.act(ANA, id, ASK);
    await allTries();
    expect(answer).not.toHaveBeenCalled();
    expect(await seen(games, ANA, id)).toMatchObject({ rivalTyping: true, rival: PLAYING });
    expect(logs).toMatchObject([{ gameId: id, message: "The rival's turn wasn't saved" }]);

    budget.reserve = reserve;
    await vi.advanceTimersByTimeAsync(26_000);

    expect(await seen(games, ANA, id)).toMatchObject({ rivalTyping: false, view: { phase: "reviewing" } });
    await games.stop();
  });

  it("stays high when a cost can't be saved, and the log says it, but the game goes on", async () => {
    const { games, store, budget, logs } = start({ ai: aiLike(instantRival()) });
    const id = await startedGame(games, ANA, "player", "ai");
    budget.total = 0;
    const reserve = vi.spyOn(budget, "reserve").mockImplementation((most) => {
      budget.total += most;
      return Promise.resolve({ total: budget.total, reserve: { settle: () => Promise.reject(new Error("no")) } });
    });

    await games.act(ANA, id, ASK);
    await vi.advanceTimersByTimeAsync(0);

    expect(await seen(games, ANA, id)).toMatchObject({ view: { phase: "reviewing" } });
    expect(reserve.mock.calls).toEqual([[500_000, 2_000_000_000]]);
    expect(budget.total).toBe(500_000);
    expect((await store.load(id))!.ai).toMatchObject({ calls: 1, cost: 250_000 });
    expect(logs).toMatchObject([{ message: "The cost of a call wasn't saved" }]);
  });
});

it("a server without the AI leaves the choice to the person of a game that has it", async () => {
  const { games: withAi, store } = start({ ai: aiLike(instantRival()) });
  const { games, logs } = start({ ai: null }, store);
  const id = await startedGame(withAi, ANA, "player", "ai");

  expect(await games.act(ANA, id, ASK)).toEqual(OK);
  await vi.advanceTimersByTimeAsync(0);
  expect(await seen(games, ANA, id)).toMatchObject({ rival: RESTING });
  expect(logs).toEqual([{ gameId: id, reason: "no_ai", message: "The AI can't play" }]);

  expect(await games.chooseRival(ANA, id, "simple")).toEqual(OK);
  await vi.advanceTimersByTimeAsync(0);
  expect(await seen(games, ANA, id)).toMatchObject({ rival: { type: "simple" }, view: { phase: "reviewing" } });
});
