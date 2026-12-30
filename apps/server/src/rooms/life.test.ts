import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomsOptions } from "./rooms";
import {
  act,
  ANA,
  anasRoom,
  BEN,
  connectionOf,
  enter,
  EVE,
  gameSeen,
  goAway,
  inTurn,
  MemoryRoomStore,
  newRooms,
  OK,
  playing,
  refused,
  rejected,
  seen,
  twoFriends,
  watch,
} from "./testing";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const NOT_FOUND = refused("room_not_found");
const noServer = () => Promise.resolve(new Set<string>());

let stops: (() => Promise<void>)[] = [];

/** A server that also does what is due. */
function running(options?: Partial<RoomsOptions>) {
  const { rooms } = newRooms(options);
  rooms.run();
  stops.push(() => rooms.stop());
  return rooms;
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  await Promise.all(stops.map((stop) => stop()));
  stops = [];
  vi.useRealTimers();
});

describe("an admin who is away", () => {
  it("is replaced by the friend after 2 minutes", async () => {
    const rooms = running();
    const code = await twoFriends(rooms);
    await goAway(rooms, ANA, code);
    const adminChangeAt = Date.now() + 2 * MINUTE;

    await pass(2 * MINUTE - SECOND);
    expect((await seen(rooms, BEN, code)).room).toMatchObject({ admin: "rival", adminChangeAt, rival: { connected: false } });
    await pass(2 * SECOND);
    expect((await seen(rooms, BEN, code)).room).toMatchObject({ admin: "player", adminChangeAt: null });

    await watch(rooms, ANA, code);
    expect((await seen(rooms, ANA, code)).room).toMatchObject({ admin: "rival", adminChangeAt: null });
  });

  it("goes on if they come back before", async () => {
    const rooms = running();
    const code = await twoFriends(rooms);
    await goAway(rooms, ANA, code);

    await pass(2 * MINUTE - SECOND);
    await watch(rooms, ANA, code);
    await pass(5 * MINUTE);

    expect((await seen(rooms, ANA, code)).room).toMatchObject({ admin: "player", adminChangeAt: null });
  });

  it("is only replaced when the friend is here", async () => {
    const store = new MemoryRoomStore();
    const rooms = running({ store });
    const code = await twoFriends(rooms);
    await goAway(rooms, ANA, code);
    await goAway(rooms, BEN, code);
    const closesAt = Date.now() + 30 * MINUTE;

    await pass(5 * MINUTE);
    expect((await seen(rooms, ANA, code)).room.admin).toBe("player");
    // Nothing to do until then, although the 2 minutes are over.
    expect([...store.work.values()]).toEqual([closesAt]);

    await watch(rooms, BEN, code);
    await pass(2 * SECOND);
    expect((await seen(rooms, ANA, code)).room.admin).toBe("rival");
  });

  it("isn't replaced by a friend whose server has died", async () => {
    const store = new MemoryRoomStore();
    const { rooms } = newRooms({ store });
    const code = await twoFriends(rooms);
    await goAway(rooms, ANA, code);
    await pass(3 * MINUTE);

    running({ store, aliveAmong: noServer });
    await pass(2 * SECOND);

    expect((await seen(rooms, ANA, code)).room).toMatchObject({ admin: "player", rival: { connected: false } });
  });

  it("isn't replaced while playing, but the friend can claim the win", async () => {
    const rooms = running();
    const code = await playing(rooms);
    await goAway(rooms, ANA, code);
    const { room, game } = await seen(rooms, BEN, code);
    expect(room).toMatchObject({ rival: { connected: false }, adminChangeAt: null });
    expect(game?.view).toMatchObject({ other: { connected: false }, claimWinAt: Date.now() + 2 * MINUTE });

    await pass(2 * MINUTE - 1);
    expect(await rooms.act(BEN, code, { type: "claimWin" })).toEqual(rejected("claim_not_available"));
    await pass(1);
    expect((await seen(rooms, BEN, code)).room.admin).toBe("rival");
    await act(rooms, BEN, code, { type: "claimWin" });
    expect((await gameSeen(rooms, ANA, code)).summary?.result).toEqual({ winner: "rival", reason: "claimed" });

    await pass(2 * SECOND);
    expect((await seen(rooms, BEN, code)).room.admin).toBe("player");
  });
});

describe("a connection", () => {
  it("that comes back while playing is known by the rules", async () => {
    const { rooms } = newRooms();
    const code = await playing(rooms);

    await goAway(rooms, BEN, code);
    await watch(rooms, BEN, code, "two");

    expect((await gameSeen(rooms, ANA, code)).view).toMatchObject({ other: { connected: true }, claimWinAt: null });
  });

  it("only counts if it is the last one of the person", async () => {
    const { rooms } = newRooms();
    const code = await twoFriends(rooms);
    await watch(rooms, BEN, code, "two");
    const { version } = (await seen(rooms, ANA, code)).room;

    expect(await rooms.connectionClosed(BEN, code, connectionOf(BEN, "one"))).toEqual(OK);
    expect((await seen(rooms, ANA, code)).room).toMatchObject({ version, rival: { connected: true } });

    expect(await rooms.connectionClosed(BEN, code, connectionOf(BEN, "two"))).toEqual(OK);
    expect((await seen(rooms, ANA, code)).room).toMatchObject({ version: version + 1, rival: { connected: false } });
  });

  it("of a server that has died is closed soon", async () => {
    const rooms = running({ aliveAmong: () => Promise.resolve(new Set(["two"])) });
    const code = await twoFriends(rooms);
    await watch(rooms, BEN, code, "two");

    await pass(31 * SECOND);

    expect((await seen(rooms, BEN, code)).room).toMatchObject({ player: { connected: true }, rival: { connected: false } });
  });
});

describe("the timer", () => {
  it("passes the turns by itself", async () => {
    const rooms = running();
    const code = await playing(rooms, { timerMinutes: 1 });

    await pass(MINUTE - SECOND);
    expect((await gameSeen(rooms, ANA, code)).view.turnNumber).toBe(1);
    await pass(2 * SECOND);
    expect((await gameSeen(rooms, ANA, code)).view.turnNumber).toBe(2);
    await pass(MINUTE);
    expect((await gameSeen(rooms, ANA, code)).view.turnNumber).toBe(3);
  });

  it("wins over an action at the same moment, and is saved although the action is refused", async () => {
    const { rooms } = newRooms();
    const code = await playing(rooms, { timerMinutes: 1 });
    const [late, other] = await inTurn(rooms, code);
    await pass(MINUTE - 1);
    await act(rooms, late, code, { type: "setCard", position: 0, down: true });
    const { version, view } = await gameSeen(rooms, other, code);
    expect(view.turnNumber).toBe(1);
    await pass(1);

    expect(await rooms.act(late, code, { type: "ask", text: "Bald?" })).toEqual(rejected("not_your_turn"));

    const after = await gameSeen(rooms, other, code);
    expect(after.version).toBe(version + 1);
    expect(after.view).toMatchObject({ turn: "player", turnNumber: 2, history: [], deadline: Date.now() + MINUTE });
  });
});

describe("after a long time without any server", () => {
  it("everything that is due happens in one change", async () => {
    const store = new MemoryRoomStore();
    const { rooms } = newRooms({ store });
    const code = await playing(rooms, { timerMinutes: 1 });
    const { version } = (await seen(rooms, ANA, code)).room;
    await pass(20 * MINUTE);

    running({ store, aliveAmong: noServer });
    await pass(SECOND);

    const { room, game } = await seen(rooms, ANA, code);
    const away = { connected: false };
    expect(room).toMatchObject({ version: version + 1, state: "playing", player: away, rival: away });
    expect(game?.view).toMatchObject({ turnNumber: 2, other: away, deadline: Date.now() + MINUTE });

    await pass(30 * MINUTE + SECOND);
    expect(await rooms.messagesFor(ANA, code)).toBeNull();
    expect(await rooms.openRoomOf(ANA)).toBeNull();
    expect(store.work.size).toBe(0);
  });
});

describe("a room", () => {
  it("says when it closes, after a game", async () => {
    const { rooms } = newRooms();
    const code = await playing(rooms);
    expect((await seen(rooms, ANA, code)).room.closesAt).toBeNull();

    expect(await rooms.leave(BEN, code)).toEqual(OK);

    expect((await seen(rooms, ANA, code)).room.closesAt).toBe(Date.now() + 30 * MINUTE);
  });

  it("keeps the plan of a change that comes while a server looks at it", async () => {
    const store = new MemoryRoomStore();
    const nothing = (): Promise<void> => Promise.resolve();
    let meanwhile = nothing;
    const aliveAmong = async (servers: readonly string[]) => {
      await meanwhile();
      return new Set(servers);
    };
    const rooms = running({ store, aliveAmong });
    const code = await anasRoom(rooms);
    meanwhile = () => {
      meanwhile = nothing;
      return goAway(rooms, ANA, code);
    };

    await pass(31 * SECOND);

    const { emptySince } = (await store.load(code))!;
    expect([...store.work.values()]).toEqual([emptySince! + 30 * MINUTE]);
  });

  it("closes 30 minutes after the last person leaves it", async () => {
    const store = new MemoryRoomStore();
    const rooms = running({ store });
    const code = await twoFriends(rooms);
    await goAway(rooms, ANA, code);
    await pass(10 * MINUTE);
    await rooms.leave(BEN, code);

    await pass(30 * MINUTE - SECOND);
    expect((await seen(rooms, ANA, code)).room.state).toBe("waiting");
    await pass(2 * SECOND);

    expect(await rooms.watch(ANA, code, connectionOf(ANA))).toEqual(NOT_FOUND);
    expect(await rooms.join(EVE, code, null)).toEqual(NOT_FOUND);
    expect(store.work.size).toBe(0);
  });

  it("goes on if somebody joins just before, and gives them time to connect", async () => {
    const rooms = running();
    const code = await anasRoom(rooms);
    await goAway(rooms, ANA, code);
    await pass(30 * MINUTE - SECOND);

    expect(await rooms.join(BEN, code, "Ben")).toEqual(OK);
    await pass(5 * SECOND);
    await watch(rooms, BEN, code);

    expect((await seen(rooms, BEN, code)).room).toMatchObject({ state: "choosing", rival: { name: "Ana" } });
  });

  it("is closed for who joins at the last moment, also if no server has looked", async () => {
    const { rooms } = newRooms();
    const code = await anasRoom(rooms);
    await goAway(rooms, ANA, code);
    await pass(30 * MINUTE);

    expect(await rooms.join(BEN, code, "Ben")).toEqual(NOT_FOUND);

    expect(await rooms.openRoomOf(ANA)).toBeNull();
    expect(await rooms.openRoomOf(BEN)).toBeNull();
  });

  it("closes 30 minutes after a game ends, although both are here", async () => {
    const rooms = running();
    const code = await playing(rooms);
    await rooms.leave(BEN, code);

    await pass(30 * MINUTE - SECOND);
    expect((await seen(rooms, ANA, code)).room.state).toBe("ended");
    await pass(2 * SECOND);

    expect(await rooms.messagesFor(ANA, code)).toBeNull();
    expect(await rooms.rematch(BEN, code)).toEqual(NOT_FOUND);
  });

  it("goes on after a rematch, or after another person joins", async () => {
    const rooms = running();
    const code = await playing(rooms);
    await rooms.leave(BEN, code);
    await pass(30 * MINUTE - SECOND);
    for (const person of [ANA, BEN]) expect(await rooms.rematch(person, code)).toEqual(OK);
    await pass(MINUTE);
    expect((await seen(rooms, ANA, code)).room.state).toBe("choosing");

    for (const person of [ANA, BEN] as const) await act(rooms, person, code, { type: "choose", character: "c-extraa" });
    await rooms.start(ANA, code);
    for (const times of ["give up", "leave"]) expect(await rooms.leave(BEN, code), times).toEqual(OK);
    await pass(30 * MINUTE - SECOND);
    await enter(rooms, EVE, code);
    await pass(MINUTE);
    expect((await seen(rooms, ANA, code)).room.state).toBe("choosing");
  });

  it("stays open while somebody waits in it, without saving it again", async () => {
    const rooms = running();
    const code = await anasRoom(rooms);
    const { version } = (await seen(rooms, ANA, code)).room;

    await pass(120 * MINUTE);

    expect((await seen(rooms, ANA, code)).room).toMatchObject({ version, state: "waiting", player: { connected: true } });
  });
});
