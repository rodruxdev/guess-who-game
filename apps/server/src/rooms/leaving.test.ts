import { describe, expect, it } from "vitest";
import type { Rooms } from "./rooms";
import {
  act,
  ANA,
  BEN,
  choose,
  CHOSEN,
  enter,
  EVE,
  expectNoLeak,
  gameSeen,
  goAway,
  inTurn,
  MemoryRoomStore,
  newRooms,
  OK,
  playing,
  refused,
  seen,
  twoFriends,
} from "./testing";

describe("leaving", () => {
  it("before the start drops the game, and who stays is the admin", async () => {
    const { rooms } = newRooms();
    const code = await twoFriends(rooms);
    await choose(rooms, code);

    expect(await rooms.leave(ANA, code)).toEqual(OK);

    expect(await rooms.messagesFor(ANA, code)).toBeNull();
    expect(await rooms.openRoomOf(ANA)).toBeNull();
    const { room, game } = await seen(rooms, BEN, code);
    expect(room).toMatchObject({ state: "waiting", gameId: null, player: { hasChosen: false }, rival: null, admin: "player" });
    expect(game).toBeNull();

    await enter(rooms, ANA, code);
    expect((await seen(rooms, ANA, code)).room).toMatchObject({ state: "choosing", player: { hasChosen: false }, admin: "rival" });
  });

  it("while playing is giving up, and the second time takes them out", async () => {
    const { rooms } = newRooms();
    const code = await playing(rooms);

    expect(await rooms.leave(BEN, code)).toEqual(OK);

    expect((await gameSeen(rooms, BEN, code)).summary?.result).toEqual({ winner: "rival", reason: "surrender" });
    expect((await seen(rooms, ANA, code)).room).toMatchObject({ state: "ended", rival: { name: "lynx", connected: true } });
    expect(await rooms.openRoomOf(BEN)).toBe(code);

    expect(await rooms.leave(BEN, code)).toEqual(OK);

    expect(await rooms.messagesFor(BEN, code)).toBeNull();
    const { room, game } = await seen(rooms, ANA, code);
    expect(room).toMatchObject({ state: "ended", gameId: game?.id, rival: null });
    expect(game?.summary?.result).toEqual({ winner: "player", reason: "surrender" });
    expect(await rooms.leave(BEN, code)).toEqual(refused("room_not_found"));
  });

  it("by both leaves an empty room, where the next person is the admin and sees nothing of theirs", async () => {
    const { rooms } = newRooms();
    const code = await playing(rooms);
    for (const person of [BEN, BEN, ANA]) expect(await rooms.leave(person, code)).toEqual(OK);

    await enter(rooms, EVE, code);

    const { room, game } = await seen(rooms, EVE, code);
    expect(room).toMatchObject({ state: "waiting", gameId: null, player: { name: "panda" }, rival: null, admin: "player" });
    expect(game).toBeNull();
  });
});

describe("another person who joins after the end", () => {
  it("gets a new game, and nothing of the former one", async () => {
    const { rooms } = newRooms();
    const code = await playing(rooms);
    const [asker] = await inTurn(rooms, code);
    await act(rooms, asker, code, { type: "ask", text: "Our little secret?" });
    const former = (await gameSeen(rooms, ANA, code)).id;
    await rooms.leave(ANA, code);
    expect(await rooms.rematch(BEN, code)).toEqual(OK);
    await rooms.leave(ANA, code);

    await enter(rooms, EVE, code);

    const [eve, ben] = [await seen(rooms, EVE, code), await seen(rooms, BEN, code)];
    for (const { room, game } of [eve, ben]) {
      expect(room).toMatchObject({
        state: "choosing",
        player: { hasChosen: false, wantsRematch: false },
        rival: { hasChosen: false, wantsRematch: false },
      });
      expect(game?.id).not.toBe(former);
      expect(game).toMatchObject({ messages: [], summary: null, view: { history: [], own: { secret: null } } });
    }
    expect(eve.room).toMatchObject({ rival: { name: "lynx" }, admin: "rival" });
    const text = JSON.stringify(eve);
    for (const hidden of [former, "Our little secret?", "koala"]) expect(text).not.toContain(hidden);
  });
});

describe("a report", () => {
  it("ends the game without a winner, and each one knows who did it", async () => {
    const { rooms } = newRooms();
    const code = await twoFriends(rooms);
    expect(await rooms.report(BEN, code, null)).toEqual(refused("not_available"));
    await choose(rooms, code);
    await rooms.start(ANA, code);

    expect(await rooms.report(BEN, code, null)).toEqual(OK);

    for (const [person, reportedBy] of [[ANA, "rival"], [BEN, "player"]] as const) {
      const { room, game } = await seen(rooms, person, code);
      expect(room).toMatchObject({ state: "ended", rival: { connected: true } });
      expect(game?.summary?.result).toEqual({ winner: null, reason: "reported", reportedBy });
      expect(game?.view.result).toEqual(game?.summary?.result);
    }
  });

  it.each([
    ["was given up", (rooms: Rooms, code: string) => rooms.leave(BEN, code)],
    ["the other one had reported", (rooms: Rooms, code: string) => rooms.report(BEN, code, null)],
  ])("after the end of a game that %s is silent: both see the same as before", async (_how, end) => {
    const { rooms } = newRooms();
    const code = await playing(rooms);
    expect(await end(rooms, code)).toEqual(OK);
    // Only the version changes, because the report is saved with the room.
    const whatTheySee = async () =>
      (await Promise.all(([ANA, BEN] as const).map((person) => seen(rooms, person, code)))).map(({ room, game }) => [
        { ...room, version: 0, sentAt: 0 },
        { ...game, version: 0, sentAt: 0 },
      ]);
    const before = await whatTheySee();

    expect(await rooms.report(ANA, code, "offensive")).toEqual(OK);

    expect(await whatTheySee()).toEqual(before);
  });
});

describe("a rematch", () => {
  it("starts when both ask for it, in the same mode and with the other first turn", async () => {
    const { rooms } = newRooms();
    const code = await playing(rooms, { callMode: true });
    expect(await rooms.rematch(ANA, code)).toEqual(refused("not_available"));
    await act(rooms, ANA, code, { type: "guess", character: CHOSEN[BEN].id });
    const former = await gameSeen(rooms, ANA, code);

    expect(await rooms.rematch(BEN, code)).toEqual(OK);
    const asked = (await seen(rooms, ANA, code)).room;
    expect(asked).toMatchObject({ state: "ended", player: { wantsRematch: false }, rival: { wantsRematch: true } });
    expect(await rooms.rematch(BEN, code)).toEqual(OK);
    expect((await seen(rooms, ANA, code)).room.version).toBe(asked.version);
    expect(await rooms.rematch(ANA, code)).toEqual(OK);

    const { room, game } = await seen(rooms, ANA, code);
    expect(room).toMatchObject({
      state: "choosing",
      player: { hasChosen: false, wantsRematch: false },
      rival: { hasChosen: false, wantsRematch: false },
      admin: "player",
    });
    expect(game?.id).not.toBe(former.id);
    expect(game).toMatchObject({ messages: [], summary: null, view: { callMode: true, history: [] } });
    expect(game?.view.firstTurn).not.toBe(former.view.firstTurn);
    await choose(rooms, code);
    await expectNoLeak(rooms, code);
    expect(await rooms.start(ANA, code)).toEqual(OK);
    await expectNoLeak(rooms, code);
  });

  it("starts once when both ask at the same moment, in two servers", async () => {
    const store = new MemoryRoomStore();
    const { rooms } = newRooms({ store });
    const { rooms: onAnotherServer } = newRooms({ store });
    const code = await playing(rooms);
    await rooms.leave(ANA, code);
    const { version } = (await seen(rooms, ANA, code)).room;

    expect(await Promise.all([rooms.rematch(ANA, code), onAnotherServer.rematch(BEN, code)])).toEqual([OK, OK]);

    expect((await seen(rooms, BEN, code)).room).toMatchObject({ state: "choosing", version: version + 2 });
  });

  it("needs the friend to be in the room, although they may be away", async () => {
    const { rooms } = newRooms();
    const code = await playing(rooms);
    await rooms.leave(BEN, code);
    await goAway(rooms, BEN, code);
    expect(await rooms.rematch(ANA, code)).toEqual(OK);

    await rooms.leave(BEN, code);

    expect(await rooms.rematch(ANA, code)).toEqual(refused("not_available"));
  });
});
