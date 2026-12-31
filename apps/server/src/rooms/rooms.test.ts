import { roomCodeSchema, ROOM_CODE_ALPHABET } from "@whox-that/core/protocol";
import { CAST } from "@whox-that/core/rival/testing";
import { describe, expect, it } from "vitest";
import { newCode } from "./code";
import {
  act,
  ANA,
  anasRoom,
  BEN,
  choose,
  CHOSEN,
  connectionOf,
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
  rejected,
  seen,
  twoFriends,
  watch,
} from "./testing";

const NOT_FOUND = refused("room_not_found");
const NEW_ROOM = { language: "en", timerMinutes: null, callMode: false, nickname: null } as const;
const [ofAna, ofBen, another] = [CHOSEN[ANA].id, CHOSEN[BEN].id, CAST[5]!];

describe("a new room", () => {
  it("waits for a friend, with who created it as the admin", async () => {
    const { rooms } = newRooms();

    const code = await anasRoom(rooms, { language: "pt", timerMinutes: 2 });

    const { room, game } = await seen(rooms, ANA, code);
    expect(room).toMatchObject({
      code,
      settings: { language: "pt", timerMinutes: 2, callMode: false },
      state: "waiting",
      gameId: null,
      player: { name: "koala", connected: true, hasChosen: false, wantsRematch: false },
      rival: null,
      admin: "player",
      adminChangeAt: null,
    });
    expect(game).toBeNull();
    expect(await rooms.openRoomOf(ANA)).toBe(code);
  });

  it("has another code if the first one is taken, and fails if all of them are", async () => {
    const codes = ["AAAAAA", "AAAAAA", "BBBBBB"];
    const { rooms } = newRooms({ newCode: () => codes.shift() ?? "AAAAAA" });

    expect(await rooms.create(ANA, NEW_ROOM)).toBe("AAAAAA");
    expect(await rooms.create(BEN, NEW_ROOM)).toBe("BBBBBB");
    await expect(rooms.create(EVE, NEW_ROOM)).rejects.toThrow();

    expect((await seen(rooms, ANA, "AAAAAA")).room.player.name).toBeNull();
    expect(await rooms.openRoomOf(EVE)).toBeNull();
  });

  it("is the last one for a person who creates two at the same time", async () => {
    const { rooms } = newRooms();

    const codes = await Promise.all([rooms.create(ANA, NEW_ROOM), rooms.create(ANA, NEW_ROOM)]);

    expect(await rooms.openRoomOf(ANA)).toBe(codes[1]);
  });

  it("has a code that a person can type, with any of the letters", () => {
    const codes = Array.from({ length: 1_000 }, newCode);

    for (const code of codes) expect(roomCodeSchema.parse(code)).toBe(code);
    expect(new Set(codes.join("")).size).toBe(ROOM_CODE_ALPHABET.length);
  });
});

describe("a friend who joins", () => {
  it("gets a new game, where each one is the player of their own messages", async () => {
    const { rooms } = newRooms();

    const code = await twoFriends(rooms);

    const [ana, ben] = [await seen(rooms, ANA, code), await seen(rooms, BEN, code)];
    const both = { state: "choosing", version: ana.room.version, gameId: ana.game?.id };
    expect(ana.room).toMatchObject({ ...both, player: { name: "koala" }, rival: { name: "lynx" }, admin: "player" });
    expect(ben.room).toMatchObject({ ...both, player: { name: "lynx" }, rival: { name: "koala" }, admin: "rival" });
    const game = { version: ana.room.version, rivalTyping: false, messages: [], summary: null };
    const view = { mode: "human", phase: "choosing", side: "player", other: { hasChosen: false, connected: true } };
    expect(ana.game).toMatchObject({ ...game, view, rival: { type: "person", name: "lynx" } });
    expect(ben.game).toMatchObject({ ...game, view, rival: { type: "person", name: "koala" } });
    expect(ana.game?.view.firstTurn).not.toBe(ben.game?.view.firstTurn);
    expect(await rooms.openRoomOf(BEN)).toBe(code);
  });

  it("can join again, and nothing changes", async () => {
    const { rooms } = newRooms();
    const code = await twoFriends(rooms);
    const before = await seen(rooms, BEN, code);

    expect(await rooms.join(BEN, code, "panda")).toEqual(OK);

    const after = await seen(rooms, BEN, code);
    expect(after.room).toEqual({ ...before.room, sentAt: after.room.sentAt });
  });

  it("can't be the third one, and learns nothing about the room", async () => {
    const { rooms } = newRooms();
    const code = await playing(rooms);
    const { version } = (await seen(rooms, ANA, code)).room;

    expect(await rooms.join(EVE, code, null)).toEqual(refused("room_full"));
    expect(await rooms.join(EVE, "ZZZZZZ", null)).toEqual(NOT_FOUND);
    for (const wrong of [code, "ZZZZZZ"]) {
      expect(await rooms.messagesFor(EVE, wrong)).toBeNull();
      expect(await rooms.watch(EVE, wrong, connectionOf(EVE))).toEqual(NOT_FOUND);
      expect(await rooms.act(EVE, wrong, { type: "endTurn" })).toEqual(NOT_FOUND);
      expect(await rooms.report(EVE, wrong, null)).toEqual(NOT_FOUND);
      for (const step of ["start", "leave", "rematch"] as const) {
        expect(await rooms[step](EVE, wrong)).toEqual(NOT_FOUND);
      }
    }

    expect(await rooms.openRoomOf(EVE)).toBeNull();
    expect((await seen(rooms, ANA, code)).room.version).toBe(version);
  });
});

describe("the start", () => {
  it("is only for the admin, when both have chosen and are here", async () => {
    const { rooms } = newRooms();
    const code = await anasRoom(rooms);
    expect(await rooms.start(ANA, code)).toEqual(refused("not_available"));
    expect(await rooms.act(ANA, code, { type: "choose", character: ofAna })).toEqual(refused("not_available"));

    await enter(rooms, BEN, code);
    expect(await rooms.start(ANA, code)).toEqual(rejected("not_ready"));
    await choose(rooms, code);
    expect((await seen(rooms, ANA, code)).room).toMatchObject({
      state: "choosing",
      player: { hasChosen: true },
      rival: { hasChosen: true },
    });
    expect(await rooms.start(BEN, code)).toEqual(refused("not_admin"));
    await goAway(rooms, BEN, code);
    expect(await rooms.start(ANA, code)).toEqual(refused("not_available"));
    await watch(rooms, BEN, code);
    expect(await rooms.start(ANA, code)).toEqual(OK);

    expect(await rooms.start(ANA, code)).toEqual(rejected("wrong_phase"));
    const [ana, ben] = [await seen(rooms, ANA, code), await seen(rooms, BEN, code)];
    expect(ana.room.state).toBe("playing");
    expect(ana.game?.view).toMatchObject({ phase: "asking", turnNumber: 1, own: { secret: ofAna } });
    expect(ben.game?.view).toMatchObject({ phase: "asking", turnNumber: 1, own: { secret: ofBen } });
    expect(ana.game?.view.turn).not.toBe(ben.game?.view.turn);
  });

  it("is refused if the friend leaves at the same moment, a little before", async () => {
    const { rooms } = newRooms();
    const code = await twoFriends(rooms);
    await choose(rooms, code);

    const replies = await Promise.all([rooms.leave(BEN, code), rooms.start(ANA, code)]);

    expect(replies).toEqual([OK, refused("not_available")]);
    expect((await seen(rooms, ANA, code)).room).toMatchObject({ state: "waiting", rival: null });
  });

  it("makes the friend who leaves a little later give up", async () => {
    const { rooms } = newRooms();
    const code = await twoFriends(rooms);
    await choose(rooms, code);

    const replies = await Promise.all([rooms.start(ANA, code), rooms.leave(BEN, code)]);

    expect(replies).toEqual([OK, OK]);
    const { room, game } = await seen(rooms, ANA, code);
    expect(room).toMatchObject({ state: "ended", rival: { name: "lynx" } });
    expect(game?.summary?.result).toEqual({ winner: "player", reason: "surrender" });
  });
});

describe("two actions on the same version", () => {
  it("are both kept, each one with its own version", async () => {
    const store = new MemoryRoomStore();
    const { rooms } = newRooms({ store });
    const { rooms: onAnotherServer } = newRooms({ store });
    const code = await twoFriends(rooms);
    const { version } = (await seen(rooms, ANA, code)).room;

    const replies = await Promise.all([
      rooms.act(ANA, code, { type: "choose", character: ofAna }),
      onAnotherServer.act(BEN, code, { type: "choose", character: ofBen }),
    ]);

    expect(replies).toEqual([OK, OK]);
    expect((await seen(rooms, ANA, code)).room).toMatchObject({
      version: version + 2,
      player: { hasChosen: true },
      rival: { hasChosen: true },
    });
  });
});

describe("a complete game", () => {
  it("has the chat of both, and nobody learns the other's character before the end", async () => {
    const { rooms, logs } = newRooms();
    const code = await twoFriends(rooms);
    await act(rooms, BEN, code, { type: "choose", character: ofBen });
    await expectNoLeak(rooms, code);
    await act(rooms, ANA, code, { type: "choose", character: ofAna });
    await expectNoLeak(rooms, code);
    expect(await rooms.start(ANA, code)).toEqual(OK);
    const [asker, other] = await inTurn(rooms, code);

    expect(await rooms.act(other, code, { type: "ask", text: "Bald?" })).toEqual(rejected("not_your_turn"));
    await act(rooms, asker, code, { type: "ask", text: "Bald?" });
    await expectNoLeak(rooms, code);
    await act(rooms, other, code, { type: "answer", text: "Who knows" });
    await act(rooms, asker, code, { type: "setCard", position: 3, down: true });
    await expectNoLeak(rooms, code);
    await act(rooms, asker, code, { type: "guess", character: another.id });
    await expectNoLeak(rooms, code);
    expect((await gameSeen(rooms, other, code)).messages.slice(1)).toMatchObject([
      { role: "rival", text: "Bald?" },
      { role: "player", text: "Who knows" },
      { key: "event.guessed", params: { side: "rival", character: another.name, correct: false } },
      { key: "event.turnStarted", params: { side: "player", turnNumber: 2 } },
    ]);
    await act(rooms, other, code, { type: "guess", character: CHOSEN[asker].id });

    const ends = [await gameSeen(rooms, other, code), await gameSeen(rooms, asker, code)];
    expect(ends.map(({ summary }) => summary)).toMatchObject([
      { result: { winner: "player" }, secrets: { player: CHOSEN[other].id, rival: CHOSEN[asker].id } },
      { result: { winner: "rival" }, secrets: { player: CHOSEN[asker].id, rival: CHOSEN[other].id } },
    ]);
    expect((await seen(rooms, ANA, code)).room.state).toBe("ended");
    expect(await rooms.act(ANA, code, { type: "endTurn" })).toEqual(rejected("game_ended"));
    expect(logs).toEqual([]);
  });

  it("in call mode has no turns and no chat, and tells both each wrong guess", async () => {
    const { rooms } = newRooms();
    const code = await playing(rooms, { callMode: true });
    expect(await rooms.act(ANA, code, { type: "ask", text: "Bald?" })).toEqual(rejected("wrong_phase"));

    await act(rooms, ANA, code, { type: "guess", character: another.id });
    await act(rooms, ANA, code, { type: "guess", character: another.id });
    await act(rooms, BEN, code, { type: "guess", character: another.id });

    await expectNoLeak(rooms, code);
    const guess = (side: string) => ({ key: "event.guessed", params: { side, character: another.name, correct: false } });
    const ofBoth = [await gameSeen(rooms, ANA, code), await gameSeen(rooms, BEN, code)];
    expect(ofBoth).toMatchObject([
      { view: { phase: "calling", toAct: null }, messages: [guess("player"), guess("player"), guess("rival")] },
      { view: { phase: "calling", toAct: null }, messages: [guess("rival"), guess("rival"), guess("player")] },
    ]);
    await act(rooms, BEN, code, { type: "guess", character: ofAna });
    expect((await gameSeen(rooms, ANA, code)).summary?.result).toEqual({ winner: "rival", reason: "correct_guess" });
  });
});
