import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  ANA,
  BEN,
  choose,
  CHOSEN,
  gameSeen,
  goAway,
  MemoryRoomStore,
  newRooms,
  OK,
  playing,
  twoFriends,
} from "./testing";

const GAME = { type: "game", rival: "friend", callMode: false, language: null, turns: 1 };

/** A room, and what goes to the outbox with it. */
function start() {
  const store = new MemoryRoomStore();
  return { store, outbox: store.outbox, ...newRooms({ store }) };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a game that ends", () => {
  it("is saved in the outbox and delivered, once for each game", async () => {
    const { rooms, outbox, delivered } = start();
    const code = await playing(rooms, { callMode: true });
    const first = (await gameSeen(rooms, ANA, code)).id;
    expect(outbox).toEqual([]);

    await act(rooms, BEN, code, { type: "guess", character: CHOSEN[ANA].id });
    for (const person of [ANA, BEN]) expect(await rooms.rematch(person, code)).toEqual(OK);
    await choose(rooms, code);
    expect(await rooms.start(ANA, code)).toEqual(OK);
    const second = (await gameSeen(rooms, ANA, code)).id;
    for (const times of ["give up", "leave"]) expect(await rooms.leave(ANA, code), times).toEqual(OK);

    const inCall = { ...GAME, callMode: true, winner: "person", turns: 0, endedAt: Date.now() };
    expect(outbox).toEqual([
      { ...inCall, id: first, reason: "correct_guess" },
      { ...inCall, id: second, reason: "surrender" },
    ]);
    expect(delivered).toEqual(outbox);
  });

  it("isn't kept if it never started", async () => {
    const { rooms, outbox, delivered } = start();
    const code = await twoFriends(rooms);
    await choose(rooms, code);

    expect(await rooms.leave(BEN, code)).toEqual(OK);

    expect([outbox, delivered]).toEqual([[], []]);
  });

  it("is delivered only by the change that was saved", async () => {
    const { rooms, store, outbox, delivered } = start();
    const code = await playing(rooms);
    store.beforeSave = () => {
      store.beforeSave = () => Promise.resolve();
      return goAway(rooms, ANA, code);
    };

    expect(await rooms.leave(BEN, code)).toEqual(OK);

    expect(outbox).toMatchObject([{ reason: "surrender" }]);
    expect(delivered).toEqual(outbox);
  });
});
