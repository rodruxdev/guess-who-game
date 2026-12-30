import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { personOfAccount } from "../records";
import {
  act,
  ANA,
  BEN,
  CHOSEN,
  connectionOf,
  enter,
  gameSeen,
  MemoryRoomStore,
  newRooms,
  OK,
  playing,
  refused,
  seen,
  twoFriends,
} from "./testing";

const ACCOUNT = personOfAccount("ben");
const free = () => Promise.resolve(true);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function start() {
  const store = new MemoryRoomStore();
  return { store, outbox: store.outbox, ...newRooms({ store }) };
}

it("gives the place of a guest in a room to their account, and the friend notices nothing", async () => {
  const { rooms } = start();
  const code = await playing(rooms);
  const before = await seen(rooms, ANA, code);

  await rooms.handOver(BEN, ACCOUNT, free);

  const { room, game } = await seen(rooms, ANA, code);
  const version = before.room.version + 1;
  expect({ room, game }).toEqual({ room: { ...before.room, version }, game: { ...before.game, version } });
  expect(await rooms.openRoomOf(ACCOUNT)).toBe(code);
  expect(await rooms.openRoomOf(BEN)).toBeNull();
  expect(await rooms.messagesFor(BEN, code)).toBeNull();
  expect(await rooms.leave(BEN, code)).toEqual(refused("room_not_found"));
  expect((await rooms.messagesFor(ACCOUNT, code))?.game?.view.own.secret).toBe(CHOSEN[BEN].id);
});

it("still notices when the connection of the guest closes", async () => {
  const { rooms } = start();
  const code = await playing(rooms);
  await rooms.handOver(BEN, ACCOUNT, free);

  expect(await rooms.connectionClosed(code, connectionOf(BEN))).toEqual(OK);
  expect((await seen(rooms, ANA, code)).room.rival?.connected).toBe(false);

  expect(await rooms.watch(ACCOUNT, code, "two/new")).toEqual(OK);
  expect((await seen(rooms, ANA, code)).room.rival?.connected).toBe(true);
});

it("tries again if the friend acts at the same moment", async () => {
  const { rooms, store } = start();
  const code = await playing(rooms);
  store.beforeSave = () => {
    store.beforeSave = () => Promise.resolve();
    return rooms.act(ANA, code, { type: "setCard", position: 0, down: true });
  };

  await rooms.handOver(BEN, ACCOUNT, free);

  expect((await gameSeen(rooms, ANA, code)).view.own.upCount).toBe(23);
  expect(await rooms.openRoomOf(ACCOUNT)).toBe(code);
});

it("changes nothing if the account isn't free, or is the friend", async () => {
  const { rooms } = start();
  const code = await twoFriends(rooms);
  const before = await seen(rooms, BEN, code);

  await rooms.handOver(BEN, ACCOUNT, () => Promise.resolve(false));
  // As if it had no place, although it is on the other side.
  await rooms.handOver(BEN, ANA, free);

  expect(await seen(rooms, BEN, code)).toEqual(before);
  expect(await rooms.openRoomOf(BEN)).toBe(code);
});

it("does nothing for a guest without a room", async () => {
  const { rooms } = start();
  await rooms.handOver(BEN, ACCOUNT, free);
  const code = await twoFriends(rooms);
  expect(await rooms.leave(BEN, code)).toEqual(OK);

  await rooms.handOver(BEN, ACCOUNT, free);

  expect(await rooms.openRoomOf(ACCOUNT)).toBeNull();
  await enter(rooms, BEN, code);
});

it("counts how the game ended for each account, and nothing after a report", async () => {
  const { rooms, outbox } = start();
  const code = await playing(rooms, { callMode: true });
  const anas = personOfAccount("ana");
  await rooms.handOver(ANA, anas, free);
  await rooms.handOver(BEN, ACCOUNT, free);

  expect(await rooms.act(ACCOUNT, code, { type: "guess", character: CHOSEN[ANA].id })).toEqual(OK);

  expect(outbox).toMatchObject([
    { winner: "person", accounts: [{ account: "ana", result: "loss" }, { account: "ben", result: "win" }] },
  ]);

  const { rooms: others, outbox: reported } = start();
  const other = await playing(others);
  await others.handOver(BEN, ACCOUNT, free);
  expect(await others.report(ANA, other, "offensive")).toEqual(OK);
  expect(reported[0]).toMatchObject({ type: "game", reason: "reported" });
  expect(reported[0]).not.toHaveProperty("accounts");
});

it("counts a game of an account against a guest only for the account", async () => {
  const { rooms, outbox } = start();
  const code = await playing(rooms, { callMode: true });
  await rooms.handOver(BEN, ACCOUNT, free);

  await act(rooms, ANA, code, { type: "guess", character: CHOSEN[BEN].id });

  expect(outbox).toMatchObject([{ accounts: [{ account: "ben", result: "loss" }] }]);
});
