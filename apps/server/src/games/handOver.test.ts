import { expect, it, vi } from "vitest";
import { personOfAccount } from "../records";
import { act, MemoryStore, newGames, seen, settled, startedGame } from "./testing";

const GUEST = "guest";
const ACCOUNT = personOfAccount("ana");
const OK = { ok: true };
const NOT_FOUND = { ok: false, error: { code: "game_not_found" } };
const free = () => Promise.resolve(true);

function start(options: Parameters<typeof newGames>[0] = {}) {
  const store = new MemoryStore();
  return { store, outbox: store.outbox, ...newGames({ store, ...options }) };
}

it("gives the unfinished game to the account, and the guest has nothing left", async () => {
  const { games, store, outbox } = start();
  const id = await startedGame(games, GUEST, "player");
  const before = await seen(games, GUEST, id);

  await games.handOver(GUEST, ACCOUNT, free);

  expect(await games.unfinishedGameOf(ACCOUNT)).toBe(id);
  expect(await seen(games, ACCOUNT, id)).toEqual({ ...before, version: before.version + 1, sentAt: expect.any(Number) as number });
  expect(await games.unfinishedGameOf(GUEST)).toBeNull();
  expect(await games.messageFor(GUEST, id)).toBeNull();
  expect(await games.act(GUEST, id, { type: "endTurn" })).toEqual(NOT_FOUND);

  const character = (await store.load(id))!.state.sides.rival.secret!;
  expect(await games.act(ACCOUNT, id, { type: "guess", character })).toEqual(OK);
  expect(outbox).toMatchObject([{ id, accounts: [{ account: "ana", result: "win" }] }]);
});

it("doesn't use the AI game of the guest if the AI stops afterwards", async () => {
  const giveBack = vi.fn(() => Promise.resolve());
  // Without the AI, it stops at once.
  const { games } = start({ ai: null, giveBack });
  const id = await startedGame(games, GUEST, "player", "ai", ["ai:trial:guest"]);
  await games.handOver(GUEST, ACCOUNT, free);

  expect(await games.act(ACCOUNT, id, { type: "ask", text: "Is it female?" })).toEqual(OK);

  expect((await settled(games, ACCOUNT, id)).rival).toEqual({ type: "ai", hasStopped: true, isResting: true });
  await vi.waitFor(() => expect(giveBack.mock.calls).toEqual([[["ai:trial:guest"]]]));
});

it("doesn't lose the turn of a rival who is thinking", async () => {
  const { games } = start();
  const id = await startedGame(games, GUEST, "player");
  expect(await games.act(GUEST, id, { type: "ask", text: "Is it female?" })).toEqual(OK);

  await games.handOver(GUEST, ACCOUNT, free);

  expect((await settled(games, ACCOUNT, id)).view.phase).toBe("reviewing");
});

it("tries again if the game changes at the same moment", async () => {
  const { games, store } = start();
  const id = await startedGame(games, GUEST, "player");
  store.beforeSave = () => {
    store.beforeSave = () => Promise.resolve();
    return games.act(GUEST, id, { type: "setCard", position: 0, down: true });
  };

  await games.handOver(GUEST, ACCOUNT, free);

  expect((await seen(games, ACCOUNT, id)).view.own.upCount).toBe(23);
});

it("changes nothing if the account isn't free, also when it enters a game at the same moment", async () => {
  const { games, store } = start();
  const id = await startedGame(games, GUEST, "player");
  const isFree = async () => (await games.unfinishedGameOf(ACCOUNT)) === null;
  let own = "";
  store.beforeSave = async () => {
    store.beforeSave = () => Promise.resolve();
    own = await games.start(ACCOUNT, { language: "en" });
  };

  await games.handOver(GUEST, ACCOUNT, isFree);

  expect(await games.unfinishedGameOf(ACCOUNT)).toBe(own);
  expect(await games.unfinishedGameOf(GUEST)).toBe(id);
});

it("leaves a game that has ended with the guest, and does nothing without a game", async () => {
  const { games } = start();
  await games.handOver(GUEST, ACCOUNT, free);
  const id = await startedGame(games, GUEST, "player");
  expect(await games.leave(GUEST, id)).toEqual(OK);

  await games.handOver(GUEST, ACCOUNT, free);

  expect((await seen(games, GUEST, id)).view.phase).toBe("ended");
  expect(await games.messageFor(ACCOUNT, id)).toBeNull();
});

it("counts a game that the account loses, and none of a guest", async () => {
  const { games, outbox } = start();
  for (const person of [ACCOUNT, GUEST]) {
    const id = await startedGame(games, person, "player");
    await act(games, person, id, { type: "setCard", position: 0, down: true });
    expect(await games.leave(person, id)).toEqual(OK);
  }

  expect(outbox).toMatchObject([{ accounts: [{ account: "ana", result: "loss" }] }, { reason: "surrender" }]);
  expect(outbox[1]).not.toHaveProperty("accounts");
});
