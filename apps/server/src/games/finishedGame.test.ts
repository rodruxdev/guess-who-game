import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { finishedGame } from "./finishedGame";
import type { Games } from "./games";
import type { Match } from "./match";
import { act, instantRival, MemoryStore, newGames, seen, startedGame } from "./testing";

const ANA = "ana";
const ACCOUNT = "account:ana";
const OK = { ok: true };
const HOUR = 60 * 60_000;
const GAME = { type: "game", rival: "simple", callMode: false, language: "en" };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** The games of a server, and what goes to the outbox with them. */
function start(options: Parameters<typeof newGames>[0] = {}) {
  const store = new MemoryStore();
  return { store, outbox: store.outbox, ...newGames({ store, ...options }) };
}

it("saves a game in the outbox when the person wins or leaves, and delivers it", async () => {
  const { games, store, outbox, delivered } = start();
  const won = await startedGame(games, ANA, "player");
  // The helper leaves the games where the other side starts, but they never started.
  expect(outbox).toEqual([]);

  const character = (await store.load(won))!.state.sides.rival.secret!;
  expect(await games.act(ANA, won, { type: "guess", character })).toEqual(OK);
  const left = await startedGame(games, ANA, "player");
  expect(await games.leave(ANA, left)).toEqual(OK);

  const ended = { ...GAME, turns: 1, endedAt: Date.now() };
  expect(outbox).toEqual([
    { ...ended, id: won, winner: "person", reason: "correct_guess" },
    { ...ended, id: left, winner: "rival", reason: "surrender" },
  ]);
  expect(delivered).toEqual(outbox);
});

it("saves a game that the rival wins", async () => {
  const store = new MemoryStore();
  let secret = "";
  const playTurn = () => Promise.resolve({ type: "guess", character: secret });
  const { games, delivered } = start({ store, rival: { ...instantRival(), playTurn } });
  const id = await startedGame(games, ANA, "player");
  secret = (await store.load(id))!.state.sides.player.secret!;

  await act(games, ANA, id, { type: "endTurn" });

  expect((await seen(games, ANA, id)).view.phase).toBe("ended");
  expect(store.outbox).toMatchObject([{ ...GAME, id, winner: "rival", reason: "correct_guess", turns: 2 }]);
  expect(delivered).toEqual(store.outbox);
});

it.each<[string, (games: Games) => Promise<unknown>]>([
  ["they didn't come back in 24 hours", () => vi.advanceTimersByTimeAsync(24 * HOUR + 2_000)],
  ["they started another game", (games) => games.start(ACCOUNT, { language: "en" })],
])("saves an unfinished game as a draw, also for their account, when %s", async (_why, goAway) => {
  const { games, outbox, delivered } = start();
  games.run();
  const id = await startedGame(games, ACCOUNT, "player");

  await goAway(games);

  const accounts = [{ account: "ana", result: "draw" }];
  expect(outbox).toMatchObject([{ ...GAME, id, winner: null, reason: "abandoned", accounts }]);
  expect(delivered).toEqual(outbox);
  await games.stop();
});

it.each([
  ["a draw", "no_discards", [{ account: "ana", result: "draw" }]],
  ["a report", "reported", undefined],
] as const)("counts %s for its accounts as it should", (_what, reason, accounts) => {
  const at = (phase: string, result: object | null) =>
    ({ id: "1", state: { phase, result, callMode: false, turnNumber: 9 } }) as unknown as Match;
  const people = { player: "account:ana", rival: "guest" };
  const about = { rival: "friend", language: null, endedAt: 1, people } as const;

  const [entry] = finishedGame(at("asking", null), at("ended", { winner: null, reason }), about);

  expect(entry).toMatchObject({ winner: null, reason });
  expect(entry?.accounts).toEqual(accounts);
  expect(entry).not.toHaveProperty("people");
});

it("doesn't keep a game that never started", async () => {
  const { games, outbox, delivered } = start();

  expect(await games.leave(ANA, await games.start(ANA, { language: "en" }))).toEqual(OK);

  expect([outbox, delivered]).toEqual([[], []]);
});

it("delivers a game only for the change that was saved", async () => {
  const { games, store, outbox, delivered } = start();
  const id = await startedGame(games, ANA, "player");
  store.beforeSave = () => {
    store.beforeSave = () => Promise.resolve();
    return games.act(ANA, id, { type: "setCard", position: 0, down: true });
  };

  expect(await games.leave(ANA, id)).toEqual(OK);

  expect(outbox).toMatchObject([{ id, reason: "surrender" }]);
  expect(delivered).toEqual(outbox);
});
