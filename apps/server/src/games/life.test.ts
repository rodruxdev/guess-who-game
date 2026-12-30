import type { Character, CharacterSetAdapter } from "@whox-that/core/characters";
import { CAST } from "@whox-that/core/rival/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, adapterWith, aiLike, instantRival, MemoryStore, newGames, seen, settled, startedGame } from "./testing";

const ANA = "ana";
const OK = { ok: true };
const HOUR = 60 * 60_000;
const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("starting another game", () => {
  it("ends the unfinished one as a loss, and only the new one is left to go back to", async () => {
    const { games } = newGames();
    expect(await games.unfinishedGameOf(ANA)).toBeNull();
    const first = await startedGame(games, ANA, "player");
    expect(await games.unfinishedGameOf(ANA)).toBe(first);

    const second = await games.start(ANA, { language: "en" });

    expect(await settled(games, ANA, first)).toMatchObject({
      summary: { result: { winner: "rival", reason: "abandoned" } },
    });
    expect(await games.unfinishedGameOf(ANA)).toBe(second);
  });

  it("leaves only one unfinished game when a person starts several at the same time", async () => {
    const { games } = newGames();

    const ids = await Promise.all([1, 2, 3].map(() => games.start(ANA, { language: "en" })));

    const phases = await Promise.all(ids.map(async (id) => (await seen(games, ANA, id)).view.phase));
    expect(phases.filter((phase) => phase !== "ended")).toHaveLength(1);
  });

  it("alternates the first turn after the previous game, which may be unfinished", async () => {
    const { games } = newGames();
    let previousGameId = await games.start(ANA, { language: "en" });

    for (let times = 0; times < 6; times++) {
      const { firstTurn } = (await seen(games, ANA, previousGameId)).view;
      const id = await games.start(ANA, { language: "en", previousGameId });
      expect((await seen(games, ANA, id)).view.firstTurn).toBe(firstTurn === "player" ? "rival" : "player");
      previousGameId = id;
    }
  });

  it("has a random first turn when the previous game is gone or isn't theirs", async () => {
    const { games } = newGames();
    const ofEve = await games.start("eve", { language: "en" });

    for (const previousGameId of [ofEve, "no-game"]) {
      const turns = new Set<string>();
      for (let times = 0; times < 12; times++) {
        const id = await games.start(ANA, { language: "en", previousGameId });
        turns.add((await seen(games, ANA, id)).view.firstTurn);
      }
      expect(turns).toEqual(new Set(["player", "rival"]));
    }
    expect(await games.unfinishedGameOf("eve")).toBe(ofEve);
  });
});

describe("leaving", () => {
  it("is a loss, also before choosing, and only once", async () => {
    const { games } = newGames();
    const id = await games.start(ANA, { language: "en" });

    expect(await games.leave(ANA, id)).toEqual(OK);

    expect(await settled(games, ANA, id)).toMatchObject({
      summary: { result: { winner: "rival", reason: "abandoned" }, secrets: { player: null } },
    });
    expect(await games.unfinishedGameOf(ANA)).toBeNull();
    expect(await games.leave(ANA, id)).toEqual({
      ok: false,
      error: { code: "rejected", rejection: { code: "game_ended" } },
    });
  });
});

it("a game that has ended is deleted 1 hour later", async () => {
  const { games } = newGames();
  const id = await startedGame(games, ANA, "player");
  expect(await games.leave(ANA, id)).toEqual(OK);
  await settled(games, ANA, id);

  await vi.advanceTimersByTimeAsync(HOUR - 1_000);
  expect((await seen(games, ANA, id)).view.phase).toBe("ended");

  await vi.advanceTimersByTimeAsync(2_000);
  expect(await games.messageFor(ANA, id)).toBeNull();
});

describe("24 hours without an action", () => {
  it("are a loss, and then the game is deleted", async () => {
    const { games } = newGames();
    games.run();
    const id = await startedGame(games, ANA, "player");

    await vi.advanceTimersByTimeAsync(24 * HOUR - 1);
    expect(await games.unfinishedGameOf(ANA)).toBe(id);
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await seen(games, ANA, id)).summary?.result).toEqual({ winner: "rival", reason: "abandoned" });

    await vi.advanceTimersByTimeAsync(HOUR);
    expect(await games.messageFor(ANA, id)).toBeNull();
    await games.stop();
  });

  it("start again with each action, but not with a look at the game", async () => {
    const store = new MemoryStore();
    const { games } = newGames({ store });
    games.run();
    const id = await startedGame(games, ANA, "player");

    await vi.advanceTimersByTimeAsync(23 * HOUR);
    await act(games, ANA, id, { type: "setCard", position: 0, down: true });
    await vi.advanceTimersByTimeAsync(23 * HOUR);
    expect(await games.watch(ANA, id)).toEqual(OK);
    expect(await games.unfinishedGameOf(ANA)).toBe(id);
    await vi.advanceTimersByTimeAsync(HOUR + 2_000);
    expect(await games.unfinishedGameOf(ANA)).toBeNull();

    expect([...store.work]).toEqual([]);
    await games.stop();
  });

  it("don't end a game where the person acted while a server was taking its end", async () => {
    const store = new MemoryStore();
    const { games } = newGames({ store });
    const id = await startedGame(games, ANA, "player");
    await store.moveWork({ type: "end", id }, Date.now());
    games.run();

    await vi.advanceTimersByTimeAsync(2_000);

    expect(await games.unfinishedGameOf(ANA)).toBe(id);
    await games.stop();
  });
});

describe("a game where the person hasn't chosen a character", () => {
  it.each(["simple", "ai"] as const)("ends after 30 minutes against the %s rival, and nothing is left of it", async (opponent) => {
    const store = new MemoryStore();
    const findMismatches = vi.fn(() => Promise.resolve([]));
    const rival = { ...instantRival(), findMismatches };
    const { games, logs } = newGames({ store, rival, ai: aiLike(rival) });
    const id = await games.start(ANA, { language: "en", opponent });
    games.run();

    await vi.advanceTimersByTimeAsync(30 * MINUTE - 1);
    expect(await games.unfinishedGameOf(ANA)).toBe(id);
    await vi.advanceTimersByTimeAsync(2_000);

    // Who still looks at it learns that it has ended.
    expect((await seen(games, ANA, id)).summary?.result).toEqual({ winner: "rival", reason: "abandoned" });
    expect(await games.unfinishedGameOf(ANA)).toBeNull();
    expect([store.outbox, [...store.work], logs]).toEqual([[], [], []]);
    // It has no answers to check.
    expect(findMismatches).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(await games.messageFor(ANA, id)).toBeNull();
    await games.stop();
  });

  it("is deleted soon after they leave it, also if they had moved cards", async () => {
    const store = new MemoryStore();
    const { games } = newGames({ store });
    const id = await games.start(ANA, { language: "en" });
    await act(games, ANA, id, { type: "setCard", position: 0, down: true });

    expect(await games.leave(ANA, id)).toEqual(OK);
    expect(await games.watch(ANA, id)).toEqual(OK);

    expect([store.outbox, [...store.work]]).toEqual([[], []]);
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(await games.messageFor(ANA, id)).toBeNull();
  });

  it("is deleted by itself if no server ends it", async () => {
    const { games } = newGames();
    const id = await games.start(ANA, { language: "en" });

    await vi.advanceTimersByTimeAsync(40 * MINUTE);

    expect(await games.messageFor(ANA, id)).toBeNull();
  });

  it("has 24 hours from the moment when they choose", async () => {
    const { games } = newGames();
    games.run();
    const id = await games.start(ANA, { language: "en" });
    await vi.advanceTimersByTimeAsync(29 * MINUTE);
    expect(await games.act(ANA, id, { type: "choose", character: CAST[0]!.id })).toEqual(OK);

    await vi.advanceTimersByTimeAsync(24 * HOUR - 1_000);
    expect(await games.unfinishedGameOf(ANA)).toBe(id);
    await vi.advanceTimersByTimeAsync(3_000);

    expect(await games.unfinishedGameOf(ANA)).toBeNull();
    await games.stop();
  });
});

describe("two actions on the same version", () => {
  it("are both kept", async () => {
    const store = new MemoryStore();
    const { games } = newGames({ store });
    const { games: onAnotherServer } = newGames({ store });
    const id = await startedGame(games, ANA, "player");
    const { version } = await seen(games, ANA, id);

    const replies = await Promise.all([
      games.act(ANA, id, { type: "setCard", position: 1, down: true }),
      onAnotherServer.act(ANA, id, { type: "setCard", position: 2, down: true }),
    ]);

    expect(replies).toEqual([OK, OK]);
    const { version: last, view } = await seen(games, ANA, id);
    expect(view.own.cards.slice(0, 4).map(({ down }) => down)).toEqual([false, true, true, false]);
    expect(last).toBe(version + 2);
  });

  it("fail after a few tries if other changes always come first", async () => {
    const store = new MemoryStore();
    const { games } = newGames({ store });
    const { games: onAnotherServer } = newGames({ store });
    const id = await startedGame(games, ANA, "player");
    let saves = 0;
    let down = true;
    const beforeSave = async () => {
      saves++;
      store.beforeSave = () => Promise.resolve();
      await onAnotherServer.act(ANA, id, { type: "setCard", position: 1, down });
      down = !down;
      store.beforeSave = beforeSave;
    };
    store.beforeSave = beforeSave;

    await expect(games.act(ANA, id, { type: "setCard", position: 2, down: true })).rejects.toThrow();

    expect(saves).toBe(5);
  });
});

describe("the pictures", () => {
  const link = (id: string) => `https://pictures.test/${id}.png`;
  const withLinks = (cards: readonly Character[]) => cards.map((card) => ({ ...card, pictureUrl: link(card.id) }));

  it("never make a new game wait, and appear when they arrive", async () => {
    let arrive = () => {};
    const adapter = adapterWith({
      resolvePictures: (cards) =>
        new Promise((resolve) => (arrive = () => resolve({ characters: withLinks(cards), failures: [] }))),
    });
    const { games } = newGames({ adapter });
    const id = await games.start(ANA, { language: "en" });
    const before = await seen(games, ANA, id);
    expect(before.characters.map(({ pictureUrl }) => pictureUrl)).toEqual(CAST.map(() => null));

    arrive();
    await vi.advanceTimersByTimeAsync(0);

    expect((await seen(games, ANA, id)).characters).toEqual(withLinks(before.characters));
  });

  it("that the source didn't give are asked again later, only those, and the failure is a code", async () => {
    const [missing, notAllowed] = CAST;
    const resolvePictures = vi
      .fn<CharacterSetAdapter["resolvePictures"]>((cards) =>
        Promise.resolve({ characters: withLinks(cards), failures: [] }),
      )
      .mockImplementationOnce((cards) =>
        Promise.resolve({
          characters: withLinks(cards).map((card) =>
            card.id === missing!.id || card.id === notAllowed!.id ? { ...card, pictureUrl: null } : card,
          ),
          failures: [
            { characterId: missing!.id, reason: "request-failed" },
            { characterId: notAllowed!.id, reason: "picture-not-allowed" },
          ],
        }),
      );
    const { games, logs } = newGames({ adapter: adapterWith({ resolvePictures }) });
    await vi.advanceTimersByTimeAsync(0);
    await games.start(ANA, { language: "en" });
    expect(resolvePictures).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await games.start(ANA, { language: "en" });
    await games.start(ANA, { language: "en" });
    await vi.advanceTimersByTimeAsync(0);

    expect(resolvePictures.mock.calls.map(([cards]) => cards.length)).toEqual([24, 1]);
    const id = await games.start(ANA, { language: "en" });
    const without = (await seen(games, ANA, id)).characters.filter(({ pictureUrl }) => pictureUrl === null);
    expect(without.map((card) => card.id)).toEqual([notAllowed!.id]);
    expect(logs).toEqual([{ reason: "pictures_not_loaded", cards: 2, message: expect.any(String) as string }]);
  });

  it("don't matter when their source breaks", async () => {
    const resolvePictures = () => Promise.reject(new Error("secret"));
    const { games, logs } = newGames({ adapter: adapterWith({ resolvePictures }) });
    await vi.advanceTimersByTimeAsync(0);

    expect((await seen(games, ANA, await games.start(ANA, { language: "en" }))).characters).toHaveLength(24);
    expect(JSON.stringify(logs)).not.toContain("secret");
    expect(logs).toHaveLength(1);
  });
});
