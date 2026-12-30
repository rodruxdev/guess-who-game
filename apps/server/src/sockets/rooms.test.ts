import { CAST } from "@whox-that/core/rival/testing";
import { describe, expect, it, vi } from "vitest";
import { newGames } from "../games/testing";
import {
  announcedRooms,
  type Browser,
  connect,
  newPerson,
  newRedis,
  newServer,
  NOT_WATCHING,
  OK,
  refused,
} from "./testing";

const NEW_ROOM = { language: "en", timerMinutes: null, callMode: false } as const;
const NOT_AVAILABLE = refused("not_available");
const CHOOSE = { action: { type: "choose", character: CAST[0]!.id } };

/** Two servers, and a room that Ana has created. She watches it in the first one. */
async function anasRoom() {
  const redis = newRedis();
  const { store, rooms } = announcedRooms(redis);
  const { games } = newGames();
  const one = await newServer({ redis, rooms, games });
  const two = await newServer({ redis, rooms, games });
  const [ana, ben] = [newPerson(), newPerson()];
  const code = await rooms.create(ana.id, { ...NEW_ROOM, nickname: "Ana" });
  const anas = await connect(one, ana);
  expect(await anas.send("watch", { roomCode: code })).toEqual(OK);
  return { store, rooms, games, one, two, ana, ben, code, anas };
}

/** Ben has joined, and watches the room in the second server. */
async function twoFriends() {
  const friends = await anasRoom();
  const { rooms, two, ben, code } = friends;
  expect(await rooms.join(ben.id, code, "Ben")).toEqual(OK);
  const bens = await connect(two, ben);
  expect(await bens.send("watch", { roomCode: code })).toEqual(OK);
  return { ...friends, bens };
}

async function playing() {
  const friends = await twoFriends();
  const { anas, bens } = friends;
  for (const { send } of [anas, bens]) expect(await send("act", CHOOSE)).toEqual(OK);
  expect(await anas.send("start")).toEqual(OK);
  return friends;
}

describe("a room", () => {
  it("sends each change to both, in two servers, always with its game", async () => {
    const { anas, bens } = await twoFriends();
    expect(anas.rooms[0]).toMatchObject({ state: "waiting", player: { name: "Ana", connected: true }, rival: null });

    for (const { send } of [anas, bens]) expect(await send("act", CHOOSE)).toEqual(OK);
    expect(await bens.send("start")).toEqual(refused("not_admin"));
    expect(await anas.send("start")).toEqual(OK);
    expect(await anas.send("rivalChoice", { choice: "simple" })).toEqual(NOT_AVAILABLE);
    expect(await anas.send("rematch")).toEqual(NOT_AVAILABLE);
    expect(await bens.send("report")).toEqual(OK);
    expect(await bens.send("rematch")).toEqual(OK);
    expect(await anas.send("rematch")).toEqual(OK);

    for (const { rooms, games, closed } of [anas, bens]) {
      // The rematch.
      await vi.waitFor(() => expect(games.at(-1)?.view.phase).toBe("choosing"));
      const states = new Set(rooms.filter(({ gameId }) => gameId !== null).map(({ state }) => state));
      expect(states).toEqual(new Set(["choosing", "playing", "ended"]));
      expect(games.map(({ id, version }) => ({ gameId: id, version }))).toEqual(
        rooms.flatMap(({ gameId, version }) => (gameId === null ? [] : [{ gameId, version }])),
      );
      expect(closed).toEqual([]);
    }
    expect(anas.games.at(-1)?.id).toBe(bens.games.at(-1)?.id);
  });

  it("isn't for another person, nor for who has left it with a request", async () => {
    const { rooms, one, two, ben, code, anas, bens } = await twoFriends();
    const eve = newPerson();
    const eves = await connect(one, eve);
    expect(await eves.send("watch", { roomCode: code })).toEqual(refused("room_not_found"));
    expect(await eves.send("act", CHOOSE)).toEqual(NOT_WATCHING);
    const { length } = bens.rooms;

    // As the routes do when somebody enters another place.
    expect(await rooms.leave(ben.id, code)).toEqual(OK);
    expect(await rooms.join(eve.id, code, "Eve")).toEqual(OK);
    expect(await anas.send("act", CHOOSE)).toEqual(OK);

    await vi.waitFor(() => expect(anas.rooms.at(-1)).toMatchObject({ player: { hasChosen: true }, rival: { name: "Eve" } }));
    expect(await bens.send("act", CHOOSE)).toEqual(NOT_WATCHING);
    expect(bens.rooms).toHaveLength(length);
    expect(bens.closed).toEqual([]);
    expect([eves.rooms, eves.games]).toEqual([[], []]);
    expect([...one.logs, ...two.logs]).toEqual([]);
  });

  it("says that it is closed to both, and the connections stay", async () => {
    const { store, code, anas, bens } = await twoFriends();

    expect(await store.remove((await store.load(code))!)).toBe(true);

    for (const { closed, send } of [anas, bens]) {
      await vi.waitFor(() => expect(closed).toEqual([{ reason: "room_closed" }]));
      expect(await send("leave")).toEqual(NOT_WATCHING);
    }
  });
});

describe("leaving a room", () => {
  it("while playing gives up, and only the second time stops watching it", async () => {
    const { code, anas, bens } = await playing();

    expect(await bens.send("leave")).toEqual(OK);
    await vi.waitFor(() => expect(bens.games.at(-1)?.summary?.result).toEqual({ winner: "rival", reason: "surrender" }));
    expect(await bens.send("leave")).toEqual(OK);

    expect(await bens.send("leave")).toEqual(NOT_WATCHING);
    expect(await bens.send("watch", { roomCode: code })).toEqual(refused("room_not_found"));
    await vi.waitFor(() => expect(anas.rooms.at(-1)).toMatchObject({ state: "ended", rival: null }));
    expect([anas.closed, bens.closed]).toEqual([[], []]);
  });
});

describe("a report", () => {
  it.each([
    [{ reason: "offensive" }, "offensive"],
    [{}, null],
  ])("with %j is kept, but never about one answer", async (sent, reason) => {
    const { store, bens } = await playing();

    expect(await bens.send("report", { ...sent, messageId: "m1" })).toEqual(NOT_AVAILABLE);
    expect(store.outbox).toEqual([]);
    expect(await bens.send("report", sent)).toEqual(OK);

    expect(store.outbox).toMatchObject([
      { type: "game", reason: "reported" },
      { type: "report", reason },
    ]);
  });
});

describe("the messages of one connection", () => {
  it("are answered in order while it changes from one place to another", async () => {
    const { rooms, games, one, ana, code, anas } = await twoFriends();
    const gameId = await games.start(ana.id, { language: "en" });
    const setCard = { action: { type: "setCard", position: 0, down: true } };

    const replies = await Promise.all([
      anas.send("act", CHOOSE),
      anas.send("watch", { gameId }),
      anas.send("start"),
      anas.send("act", setCard),
      anas.send("watch", { roomCode: code }),
      anas.send("start"),
      anas.send("leave"),
      anas.send("leave"),
    ]);

    const notReady = { ok: false, error: { code: "rejected", rejection: { code: "not_ready" } } };
    expect(replies).toEqual([OK, OK, NOT_AVAILABLE, OK, OK, notReady, OK, NOT_WATCHING]);
    expect(await rooms.messagesFor(ana.id, code)).toBeNull();
    expect(one.logs).toEqual([]);
  });

  it("tell the room that the person is away when they watch something else", async () => {
    const { games, ana, anas, bens } = await twoFriends();

    expect(await anas.send("watch", { gameId: await games.start(ana.id, { language: "en" }) })).toEqual(OK);

    await vi.waitFor(() => expect(bens.rooms.at(-1)?.rival).toMatchObject({ name: "Ana", connected: false }));
  });
});

describe("a connection", () => {
  /** What Ben sees of Ana. */
  const isAnaHere = (bens: Browser, connected: boolean) =>
    vi.waitFor(() => expect(bens.rooms.at(-1)?.rival).toMatchObject({ name: "Ana", connected }));
  const hereFrom = (bens: Browser, start: number) => bens.rooms.slice(start).map(({ rival }) => rival?.connected);

  it("that closes leaves the person in the room, away", async () => {
    const { anas, bens } = await twoFriends();

    anas.socket.disconnect();

    await isAnaHere(bens, false);
  });

  it("closes after the messages that it had sent", async () => {
    const { one, code, anas, bens, ana } = await twoFriends();
    anas.socket.disconnect();
    await isAnaHere(bens, false);
    const next = await connect(one, ana);

    next.socket.emit("watch", { roomCode: code });
    next.socket.disconnect();

    await vi.waitFor(() => expect(hereFrom(bens, -2)).toEqual([true, false]));
  });

  it.each(["before", "after"])("of a page that is loaded again watches %s the former one closes", async (order) => {
    const { rooms, one, code, anas, bens, ana } = await twoFriends();
    const closing = vi.spyOn(rooms, "connectionClosed");
    // So the new one doesn't close it.
    one.lose();
    const next = await connect(one, ana);
    const { length } = bens.rooms;

    if (order === "after") {
      anas.socket.disconnect();
      await isAnaHere(bens, false);
    }
    expect(await next.send("watch", { roomCode: code })).toEqual(OK);
    anas.socket.disconnect();
    await vi.waitFor(() => expect(closing).toHaveBeenCalledOnce());
    expect(await closing.mock.results[0]?.value).toEqual(OK);
    expect(await bens.send("act", CHOOSE)).toEqual(OK);

    const expected = order === "after" ? [false, true, true] : [true, true];
    await vi.waitFor(() => expect(hereFrom(bens, length)).toEqual(expected));
    expect(one.logs).toEqual([]);
  });

  it("that another server had closed by mistake counts again", async () => {
    const { rooms, one, code, anas, bens, ana } = await twoFriends();

    await rooms.connectionClosed(ana.id, code, `${one.serverId}/${anas.socket.id}`);

    await vi.waitFor(() => expect(hereFrom(bens, -2)).toEqual([false, true]));
    expect(anas.closed).toEqual([]);
  });

  it("ends in Redis before the server stops", async () => {
    const { rooms, one, ben, code } = await twoFriends();

    await one.stop();

    expect((await rooms.messagesFor(ben.id, code))?.room.rival).toMatchObject({ connected: false });
  });
});

describe("when Redis comes back", () => {
  it("the room learns that a connection was closed meanwhile", async () => {
    const { store, one, anas, bens } = await twoFriends();
    const { load } = store;
    store.load = () => Promise.reject(new Error("No Redis"));
    one.lose();
    anas.socket.disconnect();
    await vi.waitFor(() => expect(one.logs).toHaveLength(1));
    expect(bens.rooms.at(-1)?.rival?.connected).toBe(true);

    store.load = load;
    one.comeBack();

    await vi.waitFor(() => expect(bens.rooms.at(-1)?.rival?.connected).toBe(false));
  });

  it("the room knows again the connections that the others had closed meanwhile", async () => {
    const { rooms, one, code, anas, bens, ana } = await twoFriends();
    one.lose();
    await rooms.connectionClosed(ana.id, code, `${one.serverId}/${anas.socket.id}`);
    await vi.waitFor(() => expect(bens.rooms.at(-1)?.rival?.connected).toBe(false));

    one.comeBack();

    await vi.waitFor(() => expect(bens.rooms.at(-1)?.rival?.connected).toBe(true));
  });

  it("without the room, its people are told that it was lost", async () => {
    const { store, one, two, anas, bens } = await twoFriends();
    for (const server of [one, two]) server.lose();
    store.load = () => Promise.resolve(null);

    // Once for each connection with Redis.
    for (const server of [one, two, one, two]) server.comeBack();

    for (const { closed, send } of [anas, bens]) {
      await vi.waitFor(() => expect(closed).toEqual([{ reason: "lost" }]));
      expect(await send("leave")).toEqual(NOT_WATCHING);
      expect(closed).toHaveLength(1);
    }
  });
});
