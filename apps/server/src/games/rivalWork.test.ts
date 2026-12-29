import type { Rival } from "@whox-that/core/rival";
import { CAST } from "@whox-that/core/rival/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { instantRival, MemoryStore, newGames, seen, settled, startedGame } from "./testing";

const ANA = "ana";
const OK = { ok: true };
const ASK = { type: "ask", text: "Is it female?" } as const;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const rivalWith = (answer: Rival["answer"]): Rival => ({ ...instantRival(), answer });
const hangs = () => new Promise<never>(() => undefined);
const allNames = CAST.map(({ name }) => name).join(", ");

describe("a rival that fails", () => {
  it.each<[string, () => Promise<unknown>, string]>([
    ["breaks", () => Promise.reject(new Error(allNames)), "rival_threw"],
    ["sends something else", () => Promise.resolve({ type: "dance", text: allNames }), "rival_malformed"],
    ["names its character", () => Promise.resolve({ type: "answer", text: allNames }), "rival_broke_rule"],
    ["names it when it can't answer", () => Promise.resolve({ type: "dontKnow", text: allNames }), "rival_broke_rule"],
    ["never answers", hangs, "rival_timeout"],
  ])("because it %s is asked 3 times, and then the game waits as it was", async (_why, fails, reason) => {
    const answer = vi.fn(fails);
    const { games, logs } = newGames({ rival: rivalWith(answer) });
    const id = await startedGame(games, ANA, "player");
    await games.act(ANA, id, ASK);
    expect(await seen(games, ANA, id)).toMatchObject({ rivalTyping: true });

    await vi.advanceTimersByTimeAsync(70_000);

    expect(answer).toHaveBeenCalledTimes(3);
    expect(await seen(games, ANA, id)).toMatchObject({
      rivalTyping: false,
      view: { phase: "answering", history: [{ text: ASK.text, answers: [] }] },
    });
    expect(logs).toEqual(Array(3).fill({ gameId: id, reason, message: "The rival failed" }));
  });

  it("goes on if a later try works, and makes a pause before each one", async () => {
    const answer = vi
      .fn<Rival["answer"]>()
      .mockRejectedValueOnce(new Error("secret"))
      .mockRejectedValueOnce(new Error("secret"))
      .mockResolvedValue({ type: "answer", text: "Yes" });
    const { games } = newGames({ rival: rivalWith(answer) });
    const id = await startedGame(games, ANA, "player");

    await games.act(ANA, id, ASK);
    await vi.advanceTimersByTimeAsync(999);
    expect(answer).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3_000);

    expect(await seen(games, ANA, id)).toMatchObject({ rivalTyping: false, view: { phase: "reviewing" } });
  });

  it.each([
    ["acts", { type: "setCard", position: 0, down: true } as const],
    ["watches", null],
  ])("is asked again when the person %s", async (_what, action) => {
    let isBroken = true;
    const answer = () => (isBroken ? Promise.reject(new Error("no")) : Promise.resolve({ type: "answer", text: "Yes" }));
    const { games } = newGames({ rival: rivalWith(answer) });
    const id = await startedGame(games, ANA, "player");
    await games.act(ANA, id, ASK);
    await vi.advanceTimersByTimeAsync(10_000);
    isBroken = false;

    expect(action ? await games.act(ANA, id, action) : await games.watch(ANA, id)).toEqual(OK);

    expect(await settled(games, ANA, id)).toMatchObject({ view: { phase: "reviewing" } });
  });
});

describe("the rival's turn", () => {
  it("and a card that the person moves while it is being saved are both kept", async () => {
    let finish: (reply: unknown) => void = () => {};
    const store = new MemoryStore();
    const { games } = newGames({ store, rival: rivalWith(() => new Promise((resolve) => (finish = resolve))) });
    const id = await startedGame(games, ANA, "player");
    await games.act(ANA, id, ASK);
    store.beforeSave = async () => {
      store.beforeSave = () => Promise.resolve();
      expect(await games.act(ANA, id, { type: "setCard", position: 3, down: true })).toEqual(OK);
    };

    finish({ type: "answer", text: "Yes" });

    const { view, messages } = await settled(games, ANA, id);
    expect(view).toMatchObject({ phase: "reviewing", own: { upCount: 23 }, history: [{ answers: ["Yes"] }] });
    expect(messages.filter(({ role }) => role === "rival")).toHaveLength(1);
  });

  it("is taken by another server when the first one dies, and isn't applied twice", async () => {
    const store = new MemoryStore();
    let answerLate: (reply: unknown) => void = () => {};
    const slow = vi.fn(() => new Promise((resolve) => (answerLate = resolve)));
    const { games: dead } = newGames({ store, rival: rivalWith(slow) });
    const id = await startedGame(dead, ANA, "player");
    // Its clock stops, so it also misses the time limit of its rival.
    const answer = vi.fn(() => Promise.resolve({ type: "answer", text: "From the second" }));
    const { games: alive } = newGames({ store, rival: rivalWith(answer) });
    await dead.act(ANA, id, ASK);
    vi.clearAllTimers();
    alive.run();

    // The person goes on moving cards, and that doesn't make them wait more for the rival.
    for (const position of [0, 1, 2, 3]) {
      expect(await alive.act(ANA, id, { type: "setCard", position, down: true })).toEqual(OK);
      await vi.advanceTimersByTimeAsync(5_000);
    }
    expect(answer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(7_000);
    expect(await seen(alive, ANA, id)).toMatchObject({
      view: { phase: "reviewing", own: { upCount: 20 }, history: [{ answers: ["From the second"] }] },
    });

    await alive.act(ANA, id, { type: "accept" });
    const { version } = await seen(alive, ANA, id);
    answerLate({ type: "answer", text: "From the first" });
    await vi.advanceTimersByTimeAsync(0);
    expect(await seen(alive, ANA, id)).toMatchObject({ version, view: { history: [{ answers: ["From the second"] }] } });
    await alive.stop();
  });

  it("never uses a late answer for the next question", async () => {
    const store = new MemoryStore();
    const answers: ((reply: unknown) => void)[] = [];
    const answer = () => new Promise((resolve) => answers.push(resolve));
    const { games: dead } = newGames({ store, rival: rivalWith(answer) });
    const id = await startedGame(dead, ANA, "player");
    await dead.act(ANA, id, ASK);
    vi.clearAllTimers();
    const { games: alive } = newGames({ store, rival: rivalWith(answer) });
    alive.run();
    await vi.advanceTimersByTimeAsync(26_000);
    const [toFirst, toFirstAgain] = answers;
    toFirstAgain!({ type: "dontKnow", text: "I can't tell" });
    await settled(alive, ANA, id);
    await alive.act(ANA, id, { type: "ask", text: "Is it bald?" });

    toFirst!({ type: "answer", text: "Yes, she is" });
    await vi.advanceTimersByTimeAsync(0);

    expect(await seen(alive, ANA, id)).toMatchObject({
      rivalTyping: true,
      view: { phase: "answering", history: [{ outcome: "unknown" }, { text: "Is it bald?", answers: [] }] },
    });
    await alive.stop();
  });

  it("isn't started by the list while the server that saved it works on it", async () => {
    const answer = vi.fn(hangs);
    const store = new MemoryStore();
    const { games } = newGames({ store, rival: rivalWith(answer) });
    const { games: other } = newGames({ store, rival: rivalWith(answer) });
    other.run();
    const id = await startedGame(games, ANA, "player");
    await games.act(ANA, id, ASK);

    // The first try, the pause and most of the second one.
    await vi.advanceTimersByTimeAsync(40_000);

    expect(answer).toHaveBeenCalledTimes(2);
    await Promise.all([games.stop(), other.stop()]);
  });

  it("goes at once to another server when the first one stops, also for an action that arrives meanwhile", async () => {
    const store = new MemoryStore();
    const { games: old } = newGames({ store, rival: rivalWith(hangs) });
    const { games: next } = newGames({ store });
    next.run();
    const thinking = await startedGame(old, ANA, "player");
    const late = await startedGame(old, "bob", "player");
    await old.act(ANA, thinking, ASK);

    const stopped = old.stop();
    await old.act("bob", late, ASK);
    await stopped;
    await vi.advanceTimersByTimeAsync(1_000);

    expect((await seen(next, ANA, thinking)).view.phase).toBe("reviewing");
    expect((await seen(next, "bob", late)).view.phase).toBe("reviewing");
    await next.stop();
  });

  it("doesn't stop the server from closing when the store fails, and nobody loses an action", async () => {
    const store = new MemoryStore();
    const { games } = newGames({ store, rival: rivalWith(hangs) });
    const id = await startedGame(games, ANA, "player");
    const another = await startedGame(games, "bob", "player");
    await games.act(ANA, id, ASK);
    vi.spyOn(store, "moveWork").mockRejectedValue(new Error("no"));

    await expect(games.stop()).resolves.toBeUndefined();

    expect(await games.act("bob", another, ASK)).toEqual(OK);
  });

  it("takes no work after it stops", async () => {
    const store = new MemoryStore();
    const { games } = newGames({ store });
    const takeWork = vi.spyOn(store, "takeWork");
    games.run();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(takeWork).toHaveBeenCalled();

    await games.stop();
    takeWork.mockClear();
    await vi.advanceTimersByTimeAsync(5_000);

    expect(takeWork).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("goes on after the store fails, and says it once", async () => {
    const store = new MemoryStore();
    const { games, logs } = newGames({ store });
    const id = await startedGame(games, ANA, "player");
    const takeWork = vi.spyOn(store, "takeWork").mockRejectedValue(new Error("secret"));
    games.run();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(logs).toHaveLength(1);
    takeWork.mockRestore();

    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);

    expect((await seen(games, ANA, id)).view.phase).toBe("ended");
    await games.stop();
  });
});

describe("the check after the end", () => {
  it("marks the answers that didn't match, and nobody sees the rival typing", async () => {
    const findMismatches = vi.fn(() => Promise.resolve([1]));
    const playTurn = () => Promise.resolve({ type: "ask", text: "Is your character bald?" });
    const { games } = newGames({ rival: { ...instantRival(), playTurn, findMismatches } });
    const id = await startedGame(games, ANA, "rival");
    await settled(games, ANA, id);
    // The helper leaves the games where the other side starts.
    findMismatches.mockClear();

    await games.act(ANA, id, { type: "answer", text: "Yes" });
    await games.leave(ANA, id);
    expect(await seen(games, ANA, id)).toMatchObject({ rivalTyping: false, view: { phase: "ended" } });

    await vi.advanceTimersByTimeAsync(0);
    expect(findMismatches).toHaveBeenCalledOnce();
    expect((await seen(games, ANA, id)).summary?.history).toMatchObject([{ id: 1, markedAsNotMatching: true }]);
  });
});
