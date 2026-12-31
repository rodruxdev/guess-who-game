// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ClosedReason, createConnection, type Place, type SendReply } from "./connection";
import { FakeSocket, gameMessage, roomMessage } from "./testing";
import type { ErrorReport } from "./types";

const GAME: Place = { gameId: "game-1" };
const ROOM: Place = { roomCode: "AB2XYZ" };
const OK = { ok: true };
const UNREACHABLE = { ok: false, error: { code: "unreachable" } };
const failed = (code: string) => ({ ok: false, error: { code } });
const ASK = { action: { type: "ask", text: "Is it female?" } } as const;

let socket: FakeSocket;
let reports: ErrorReport[];
const io = vi.fn(() => socket);

beforeEach(() => {
  vi.useFakeTimers();
  socket = new FakeSocket();
  reports = [];
  io.mockClear();
});
afterEach(() => void vi.useRealTimers());

const newConnection = () => createConnection({ io, report: (report) => reports.push(report) });
const sent = () => socket.sent.map(({ name, data }) => [name, data]);
const watchOf = (place: Place) => ["watch", place];
/** Also lets the page know what has just happened. */
const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
async function reply(answer: object): Promise<void> {
  socket.reply(answer);
  await wait();
}

/** A page that watches this place, and the server has accepted it. */
async function watching(place: Place) {
  const connection = newConnection();
  connection.watch(place);
  socket.open();
  await reply(OK);
  return connection;
}

describe("the connection", () => {
  it("waits for the first place, and only uses WebSocket", () => {
    const { watch, getSnapshot } = newConnection();
    expect(io).toHaveBeenCalledExactlyOnceWith({ transports: ["websocket"], autoConnect: false });
    expect(socket.attempts).toBe(0);
    expect(getSnapshot().connection).toBe("none");
    watch(GAME);
    expect(socket.attempts).toBe(1);
    expect(getSnapshot()).toMatchObject({ place: GAME, connection: "connecting" });
  });

  it("asks for the place each time that it opens, and is only ready when the server accepts it", async () => {
    const { getSnapshot } = await watching(GAME);
    expect(getSnapshot().connection).toBe("connected");
    const game = gameMessage();
    socket.receive("game", game);

    socket.lose();
    expect(getSnapshot()).toMatchObject({ connection: "lost", game });
    socket.open();
    expect(sent()).toEqual([watchOf(GAME), watchOf(GAME)]);
    expect(getSnapshot().connection).toBe("lost");
    await reply(OK);
    expect(getSnapshot()).toMatchObject({ connection: "connected", game });
    expect(socket.attempts).toBe(1);
  });

  it("is lost if it can't open, until it does", async () => {
    const { watch, getSnapshot } = newConnection();
    watch(GAME);
    socket.receive("connect_error", new Error("Nobody answers"));
    expect(getSnapshot().connection).toBe("lost");
    socket.open();
    await reply(OK);
    expect(getSnapshot().connection).toBe("connected");
  });

  it("is the same one for the next place, which starts with nothing", async () => {
    const { watch, getSnapshot } = await watching(GAME);
    socket.receive("game", gameMessage());
    watch(ROOM);
    expect(getSnapshot()).toEqual({
      place: ROOM,
      connection: "connecting",
      room: null,
      game: null,
      clock: null,
      closed: null,
    });
    expect(sent()).toEqual([watchOf(GAME), watchOf(ROOM)]);
    expect(socket.attempts).toBe(1);
  });

  it("opens only once when the place changes before that", () => {
    const { watch } = newConnection();
    watch(GAME);
    watch(ROOM);
    expect(socket.attempts).toBe(1);
    socket.open();
    expect(sent()).toEqual([watchOf(ROOM)]);
  });

  it("asks for the same place again without losing what had arrived", async () => {
    const { watchAgain, getSnapshot } = await watching(GAME);
    const game = gameMessage({ version: 7 });
    socket.receive("game", game);
    watchAgain();
    expect(getSnapshot()).toMatchObject({ place: GAME, connection: "connecting", game });
    expect(sent()).toEqual([watchOf(GAME), watchOf(GAME)]);
    socket.receive("game", gameMessage({ version: 6 }));
    expect(getSnapshot().game).toEqual(game);
    await reply(OK);
    expect(getSnapshot().connection).toBe("connected");
  });

  it("has nothing to ask again without a place", () => {
    newConnection().watchAgain();
    expect(socket.attempts).toBe(0);
  });

  it("closes with stop, without the message that loses the game, and can open again", async () => {
    const { stop, watch, getSnapshot } = await watching(GAME);
    stop();
    expect(socket.active).toBe(false);
    expect(getSnapshot()).toMatchObject({ place: null, connection: "none", game: null });
    expect(sent()).toEqual([watchOf(GAME)]);
    watch(GAME);
    expect(socket.attempts).toBe(2);
  });
});

describe("the reply to watch", () => {
  it.each([
    ["the server has a problem", () => reply(failed("server_error"))],
    ["there are too many messages", () => reply(failed("too_many_messages"))],
    ["nobody replies in 10 seconds", () => wait(10_000)],
  ])("is asked again after 3 seconds if %s", async (_, fail) => {
    const { watch, getSnapshot } = newConnection();
    watch(GAME);
    socket.open();
    await fail();
    expect(getSnapshot().connection).toBe("lost");
    await wait(2_999);
    expect(sent()).toEqual([watchOf(GAME)]);
    await wait(1);
    expect(sent()).toEqual([watchOf(GAME), watchOf(GAME)]);
    await reply(OK);
    expect(getSnapshot().connection).toBe("connected");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("isn't asked again while there is no connection", async () => {
    newConnection().watch(GAME);
    socket.open();
    await reply(failed("server_error"));
    socket.lose();
    await wait(60_000);
    expect(sent()).toEqual([watchOf(GAME)]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    [GAME, "game_not_found"],
    [ROOM, "room_not_found"],
  ])("closes %j with %s, and doesn't try again", async (place, code) => {
    const { watch, getSnapshot } = newConnection();
    watch(place);
    socket.open();
    await reply(failed(code));
    await wait(60_000);
    expect(getSnapshot()).toMatchObject({ place, connection: "none", closed: code });
    expect(sent()).toHaveLength(1);
  });

  it("isn't asked again for a place that is no longer watched", async () => {
    const { watch } = newConnection();
    watch(GAME);
    socket.open();
    await reply(failed("server_error"));
    watch(ROOM);
    await reply(OK);
    await wait(60_000);
    expect(sent()).toEqual([watchOf(GAME), watchOf(ROOM)]);
  });

  it("says nothing about the place that is watched now if it is late", async () => {
    const { watch, getSnapshot } = newConnection();
    watch(GAME);
    socket.open();
    watch(ROOM);
    socket.sent[0]!.answer(failed("game_not_found"));
    await wait();
    expect(getSnapshot()).toMatchObject({ connection: "connecting", closed: null });
    await reply(OK);
    expect(getSnapshot().connection).toBe("connected");
  });
});

describe("sending", () => {
  it.each([OK, failed("not_admin"), { ok: false, error: { code: "rejected", rejection: { code: "not_your_turn" } } }])(
    "gives the reply %j of the server",
    async (answer) => {
      const { send } = await watching(GAME);
      const replied = send("act", ASK);
      expect(sent().at(-1)).toEqual(["act", ASK]);
      await reply(answer);
      expect(await replied).toEqual(answer);
      expect(sent()).toHaveLength(2);
    },
  );

  it("sends nothing until the server accepts the place, and never later", async () => {
    const { watch, stop, send } = newConnection();
    const refused = async () => {
      expect(await send("act", ASK)).toEqual(UNREACHABLE);
      expect(sent().filter(([name]) => name === "act")).toEqual([]);
    };
    await refused();
    watch(GAME);
    await refused();
    socket.open();
    await refused();
    await reply(OK);
    socket.lose();
    await refused();
    socket.open();
    await reply(OK);
    socket.receive("closed", { reason: "lost" });
    await refused();
    stop();
    await refused();
  });

  it("asks for the place again if nobody replies in 10 seconds, because the server may have done it", async () => {
    const { send, getSnapshot } = await watching(GAME);
    const done = vi.fn<(reply: SendReply) => void>();
    void send("act", ASK).then(done);
    await wait(9_999);
    expect(done).not.toHaveBeenCalled();
    await wait(1);
    expect(done).toHaveBeenCalledExactlyOnceWith(UNREACHABLE);
    expect(sent()).toEqual([watchOf(GAME), ["act", ASK], watchOf(GAME)]);
    expect(getSnapshot().connection).toBe("lost");
    await reply(OK);
    expect(getSnapshot().connection).toBe("connected");
  });

  it("asks for the place again if the server doesn't know what the page watches", async () => {
    const { send } = await watching(GAME);
    const replied = send("act", ASK);
    await reply(failed("not_watching"));
    expect(await replied).toEqual(failed("not_watching"));
    expect(sent().at(-1)).toEqual(watchOf(GAME));
  });

  it("doesn't wait for a reply when the connection is lost, and never repeats the message", async () => {
    const { send } = await watching(GAME);
    const replied = send("act", ASK);
    socket.lose();
    expect(await replied).toEqual(UNREACHABLE);
    socket.open();
    expect(sent()).toEqual([watchOf(GAME), ["act", ASK], watchOf(GAME)]);
  });

  it("says nothing about the next place if nobody replies in the former one", async () => {
    const { send, watch, getSnapshot } = await watching(GAME);
    void send("act", ASK);
    watch(ROOM);
    await reply(OK);
    await wait(10_000);
    expect(getSnapshot().connection).toBe("connected");
    expect(sent().at(-1)).toEqual(watchOf(ROOM));
  });
});

describe("a game that arrives", () => {
  it("replaces the one before, unless it is older", async () => {
    const { getSnapshot, subscribe } = await watching(GAME);
    const listener = vi.fn();
    subscribe(listener);
    for (const [version, shown] of [[2, 2], [1, 2], [2, 2], [5, 5], [4, 5]] as const) {
      const former = getSnapshot();
      socket.receive("game", gameMessage({ version, rivalTyping: version === 2 }));
      expect(getSnapshot().game?.version).toBe(shown);
      // Nothing is drawn again because of an old one. An equal one is as good as a new one.
      expect(getSnapshot() === former).toBe(version < shown);
    }
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("is ignored if it is of another place, also after a new game", async () => {
    const { getSnapshot, watch } = await watching(GAME);
    socket.receive("game", gameMessage({ version: 9 }));
    watch({ gameId: "game-2" });
    socket.receive("game", gameMessage({ version: 10 }));
    socket.receive("room", roomMessage());
    expect(getSnapshot()).toMatchObject({ game: null, room: null, clock: null });
    const next = gameMessage({ id: "game-2", version: 1 });
    socket.receive("game", next);
    expect(getSnapshot().game).toEqual(next);
  });
});

describe("a room that arrives", () => {
  it("replaces the one before, unless it is older or another one", async () => {
    const { getSnapshot } = await watching(ROOM);
    const room = roomMessage({ version: 5 });
    socket.receive("room", room);
    socket.receive("room", roomMessage({ version: 4, state: "waiting" }));
    socket.receive("room", roomMessage({ version: 6, code: "CD3XYZ" }));
    expect(getSnapshot().room).toEqual(room);
    const same = roomMessage({ version: 5, state: "playing" });
    socket.receive("room", same);
    expect(getSnapshot().room).toEqual(same);
  });

  it("says which game is the one of the room", async () => {
    const { getSnapshot } = await watching(ROOM);
    socket.receive("game", gameMessage());
    expect(getSnapshot().game).toBeNull();
    socket.receive("room", roomMessage());
    const game = gameMessage();
    socket.receive("game", game);
    expect(getSnapshot().game).toEqual(game);
    socket.receive("room", roomMessage({ version: 2 }));
    expect(getSnapshot().game).toEqual(game);
  });

  it.each([
    ["the friend leaves", null],
    ["there is a rematch", "game-2"],
  ])("takes the former game away when %s", async (_, gameId) => {
    const { getSnapshot } = await watching(ROOM);
    socket.receive("room", roomMessage());
    socket.receive("game", gameMessage());
    socket.receive("room", roomMessage({ version: 2, gameId }));
    expect(getSnapshot()).toMatchObject({ room: { gameId }, game: null });
    socket.receive("game", gameMessage({ version: 3 }));
    expect(getSnapshot().game).toBeNull();
  });
});

describe("another version of the server", () => {
  const SECRET = "Their character is Mira";

  it.each(["game", "room", "closed"] as const)("is noticed in the message %s", async (message) => {
    const { getSnapshot } = await watching(GAME);
    const game = gameMessage();
    socket.receive("game", game);
    socket.receive(message, { ...game, reason: "lost", secret: SECRET });
    expect(getSnapshot()).toMatchObject({ connection: "none", closed: "new_version", game });
    expect(reports).toEqual([{ code: "message_not_read", message }]);
  });

  it("is noticed in the reply to an action", async () => {
    const { getSnapshot, send } = await watching(GAME);
    const replied = send("act", ASK);
    await reply({ ok: false, error: { code: "teapot", text: SECRET } });
    expect(await replied).toEqual(UNREACHABLE);
    expect(getSnapshot()).toMatchObject({ connection: "none", closed: "new_version" });
    expect(reports).toEqual([{ code: "message_not_read", message: "act" }]);
    expect(sent()).toHaveLength(2);
  });

  it("is noticed in the reply to watch, which isn't asked again", async () => {
    const { watch, getSnapshot } = newConnection();
    watch(ROOM);
    socket.open();
    await reply({ ok: "yes", text: SECRET });
    await wait(60_000);
    expect(getSnapshot()).toMatchObject({ connection: "none", closed: "new_version" });
    expect(reports).toEqual([{ code: "message_not_read", message: "watch" }]);
    expect(sent()).toHaveLength(1);
  });
});

describe("the message closed", () => {
  it.each<ClosedReason>(["opened_elsewhere", "room_closed", "lost"])(
    "with %s keeps what was there, and nothing changes it",
    async (reason) => {
      const { getSnapshot } = await watching(ROOM);
      const room = roomMessage();
      const game = gameMessage();
      socket.receive("room", room);
      socket.receive("game", game);
      socket.receive("closed", { reason });
      const closed = getSnapshot();
      expect(closed).toMatchObject({ place: ROOM, connection: "none", closed: reason, room, game });
      socket.receive("game", gameMessage({ version: 2 }));
      socket.receive("closed", { reason: "lost" });
      socket.lose();
      await wait(60_000);
      expect(getSnapshot()).toBe(closed);
      // If it was still trying, it would take the game from another browser of the same person.
      expect(socket.active).toBe(false);
      expect(socket.attempts).toBe(1);
    },
  );

  it("with opened_elsewhere cuts the connection, and only watchAgain connects", async () => {
    const { getSnapshot, watchAgain } = await watching(GAME);
    socket.receive("closed", { reason: "opened_elsewhere" });
    expect(socket.active).toBe(false);
    watchAgain();
    expect(socket.attempts).toBe(2);
    expect(getSnapshot()).toMatchObject({ connection: "connecting", closed: null });
    // Also before the reply to `watch`, because it is about the person and not about the place.
    socket.open();
    socket.receive("closed", { reason: "opened_elsewhere" });
    expect(getSnapshot().closed).toBe("opened_elsewhere");
  });

  it.each(["room_closed", "lost"])("with %s leaves the connection for the next game", async (reason) => {
    const { getSnapshot, watch } = await watching(ROOM);
    socket.receive("closed", { reason });
    expect(socket.connected).toBe(true);
    watch(GAME);
    expect(socket.attempts).toBe(1);
    await reply(OK);
    expect(getSnapshot()).toMatchObject({ connection: "connected", closed: null });
  });

  it("can be about the former place, so the server has to say it again", async () => {
    const { getSnapshot, watch } = await watching(ROOM);
    watch(GAME);
    socket.receive("closed", { reason: "room_closed" });
    expect(getSnapshot()).toMatchObject({ connection: "connecting", closed: null });
    expect(sent()).toEqual([watchOf(ROOM), watchOf(GAME), watchOf(GAME)]);
    await reply(OK);
    expect(getSnapshot().connection).toBe("connected");
  });
});

describe("the time of the server", () => {
  it("counts from the last message, whatever the clock of the computer says", async () => {
    const { serverNow, watch } = await watching(ROOM);
    expect(serverNow()).toBeNull();
    socket.receive("room", roomMessage({ sentAt: 5_000 }));
    expect(serverNow()).toBe(5_000);
    await wait(1_500);
    vi.setSystemTime(0);
    expect(serverNow()).toBe(6_500);
    socket.receive("game", gameMessage({ sentAt: 7_000 }));
    socket.lose();
    await wait(250);
    expect(serverNow()).toBe(7_250);
    watch(GAME);
    expect(serverNow()).toBeNull();
  });

  it("has the moment when the message arrived", async () => {
    const { getSnapshot } = await watching(GAME);
    await wait(1_500);
    const receivedAt = performance.now();
    socket.receive("game", gameMessage({ sentAt: 7_000 }));
    expect(getSnapshot().clock).toEqual({ sentAt: 7_000, receivedAt });
  });
});
