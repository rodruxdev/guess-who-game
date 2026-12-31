import type { IncomingMessage, Server as HttpServer } from "node:http";
import type { PlayerAction } from "@whox-that/core/game";
import {
  type GameMessage,
  type Reply,
  type RoomMessage,
  type ToBrowser,
  type ToServer,
  toServerSchemas,
} from "@whox-that/core/protocol";
import { Server, type Socket } from "socket.io";
import type { z } from "zod";
import { type Games, type Place, textOf } from "../games";
import { addressOf, isSameHost } from "../http";
import type { Person, Players } from "../players";
import type { Rooms } from "../rooms";
import type { Announcements, Arrival } from "./announcements";
import { createOpenSockets } from "./openSockets";
import { createPersonRates, createRate, type Rate } from "./rate";

/** More than enough for any message. A bigger one cuts the connection. */
const MAX_MESSAGE_BYTES = 16 * 1024;
/** Of one connection. Lowering many cards at once fits in both. */
const MAX_MESSAGES = 200;
const MESSAGES_MS = 10_000;
const MAX_WAITING = 50;

export interface SocketsOptions {
  readonly server: HttpServer;
  /** Of this server, so the others know whose connections are lost if it dies. */
  readonly serverId: string;
  readonly games: Games;
  readonly rooms: Rooms;
  readonly players: Players;
  /** How many proxies of ours are in front, as for the app. */
  readonly proxies: number;
  readonly announcements: Announcements;
  /** In milliseconds, to know how long ago a message arrived. */
  readonly now: () => number;
  readonly log: { error(details: object, message: string): void; warn(message: string): void };
  /** Goes around each answer to measure it, and gives the same reply. An unknown message has the name "unknown". */
  readonly measure?: (name: string, answer: () => Promise<Reply>) => Promise<Reply>;
}

/** One person in one browser. */
interface Connection {
  readonly socket: Socket<ToServer, ToBrowser>;
  readonly personId: string;
  /** Null until the shared clock answers. */
  arrival: Arrival | null;
  /** What the person watches. */
  place: Place | null;
  /** The codes of the rooms that may count this connection as the one of the person. */
  readonly countedIn: Set<string>;
  /** Its work, one piece after another, because the order of the actions matters. */
  answered: Promise<void>;
  /** How many messages have no answer yet. */
  waiting: number;
  /** For each message that arrives. */
  readonly fits: Rate;
}

const failed = (code: Exclude<Extract<Reply, { ok: false }>["error"]["code"], "rejected">): Reply => ({
  ok: false,
  error: { code },
});
const notAvailable = () => failed("not_available");
const tooMany = () => failed("too_many_messages");

/** For two of them, always true in only one direction. */
const isOlder = (one: Arrival, other: Arrival) =>
  one.at === other.at ? one.connectionId < other.connectionId : one.at < other.at;

/** The browser may send anything, also without a function that receives the reply. */
function parts(sent: readonly unknown[]) {
  const last = sent.at(-1);
  const reply = typeof last === "function" ? (last as (reply: Reply) => void) : () => undefined;
  return { data: sent[0], reply };
}

/** Socket.IO on the same port as the app. It keeps who is connected here, and what they watch. */
export function createSockets(options: SocketsOptions) {
  const { server, serverId, games, rooms, players, proxies, announcements, now, log } = options;
  const { measure = (_name, answer) => answer() } = options;
  const personRates = createPersonRates(now);
  const openSockets = createOpenSockets();
  let tooManyAt = -Infinity;
  const connections = new Set<Connection>();
  /** The closed ones, until their rooms know it. */
  const leaving = new Set<Connection>();
  let isClosing = false;

  /** The work must not fail. */
  function inOrder(connection: Connection, work: () => Promise<void>): void {
    connection.answered = connection.answered.then(work);
  }

  /** Without waiting for the messages before it. */
  function answerNow(name: string, answer: Reply, reply: (reply: Reply) => void): void {
    void measure(name, () => Promise.resolve(answer)).then(reply);
  }

  const nameOf = ({ socket }: Connection) => `${serverId}/${socket.id}`;

  async function watchRoom(connection: Connection, code: string): Promise<Reply> {
    const { personId, countedIn } = connection;
    // Before, because it may be saved although the reply is lost.
    countedIn.add(code);
    const reply = await rooms.watch(personId, code, nameOf(connection));
    if (!reply.ok) countedIn.delete(code);
    return reply;
  }

  /** Tells the rooms that it no longer watches. The ones that can't be told now stay for the next time. */
  async function stopCounting(connection: Connection): Promise<void> {
    const { place, countedIn } = connection;
    for (const code of countedIn) {
      if (place?.type === "room" && place.id === code) continue;
      try {
        await rooms.connectionClosed(code, nameOf(connection));
        countedIn.delete(code);
      } catch (err) {
        log.error({ err }, "A room doesn't know that a connection was closed");
      }
    }
  }

  async function sayGoodbye(connection: Connection): Promise<void> {
    connection.place = null;
    await stopCounting(connection);
    if (connection.countedIn.size === 0) leaving.delete(connection);
  }

  function forget(connection: Connection): void {
    if (!connections.delete(connection)) return;
    leaving.add(connection);
    personRates.leave(connection.personId);
    // After the messages that arrived before, because one may be the `watch`.
    inOrder(connection, () => sayGoodbye(connection));
  }

  /** Repeats it for a room, which may have saved something else. It saves nothing if the room is right. */
  async function watchAgain(connection: Connection): Promise<void> {
    const { place } = connection;
    if (place?.type !== "room" || !connections.has(connection)) return;
    try {
      await watchRoom(connection, place.id);
    } catch (err) {
      log.error({ err }, "A room doesn't know that a person is connected");
    }
  }

  /** Who sent the request of each connection. They are that person until it closes, also if they sign in or out. */
  const people = new WeakMap<IncomingMessage, Person>();

  /** Without the address. At most once a minute, because somebody could do it on purpose. */
  function sayTooMany(): void {
    if (now() - tooManyAt < 60_000) return;
    tooManyAt = now();
    log.warn("A network has too many connections. If all the people seem to come from one, PROXIES is wrong");
  }

  async function isAllowed(request: IncomingMessage): Promise<boolean> {
    if (isClosing || !isSameHost(request.headers)) return false;
    // It counts from now, so many at the same moment can't all enter, until its connection closes for any reason.
    const release = openSockets.take(addressOf(request, proxies));
    if (!release) {
      sayTooMany();
      return false;
    }
    request.socket.once("close", release);
    // Nobody else listens yet. If the browser goes away while SQLite answers, the error would end the process.
    request.socket.on("error", () => undefined);
    try {
      const { person } = await players.recognize(request.headers.cookie, false);
      if (person) people.set(request, person);
      // The server may have started to close meanwhile.
      return person !== null && !isClosing;
    } catch (err) {
      // The browser tries again by itself.
      log.error({ err }, "A person who connects can't be recognized");
      return false;
    }
  }

  const io = new Server<ToServer, ToBrowser>(server, {
    transports: ["websocket"],
    serveClient: false,
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
    allowRequest: (request, decide) => void isAllowed(request).then((canEnter) => decide(null, canEnter)),
  });

  /** All that a person may see of a place. Null if they have nothing there now. */
  async function messagesFor(
    personId: string,
    { type, id }: Place,
  ): Promise<{ room: RoomMessage | null; game: GameMessage | null } | null> {
    if (type === "room") return rooms.messagesFor(personId, id);
    const game = await games.messageFor(personId, id);
    return game && { room: null, game };
  }

  /** False if this person has nothing there now, and then they no longer watch it. */
  async function sendPlace(connection: Connection): Promise<boolean> {
    const { socket, personId, place } = connection;
    if (place === null) return true;
    try {
      const messages = await messagesFor(personId, place);
      // Meanwhile they left it, or went to another one.
      if (connection.place !== place) return true;
      if (!messages) {
        connection.place = null;
        return false;
      }
      const { room, game } = messages;
      if (room) socket.emit("room", room);
      if (game) socket.emit("game", game);
      // Such as when the other servers couldn't see this one for a while.
      if (room && !room.player.connected) inOrder(connection, () => watchAgain(connection));
    } catch (err) {
      // When Redis comes back, every connection receives its place again.
      log.error({ err }, "A game or a room wasn't sent");
    }
    return true;
  }

  /** Then every server closes the older connections of this person. Fails if they can't be told now. */
  async function announce(connection: Connection): Promise<void> {
    const at = await announcements.now();
    connection.arrival = { personId: connection.personId, connectionId: connection.socket.id, at };
    await announcements.connected(connection.arrival);
  }

  const announceAgain = (arrival: Arrival) =>
    announcements.connected(arrival).catch(() => {
      // Redis was lost again, so this is repeated when it comes back.
    });

  function receive(connection: Connection): void {
    const { socket, personId } = connection;
    const rates = personRates.enter(personId);

    /**
     * Checks each message with its schema, and answers it when the ones before are answered. If there are too
     * many, it says so at once.
     */
    function on<Schema extends z.ZodType>(
      name: string,
      schema: Schema,
      handle: (data: z.output<Schema>) => Reply | Promise<Reply>,
    ): void {
      const answer = async (data: unknown): Promise<Reply> => {
        const checked = schema.safeParse(data);
        if (!checked.success) return failed("invalid_request");
        try {
          return await handle(checked.data);
        } catch (err) {
          log.error({ err, name }, "A message failed");
          return failed("server_error");
        }
      };
      (socket as Socket).on(name, (...sent: unknown[]) => {
        const { data, reply } = parts(sent);
        if (connection.waiting === MAX_WAITING || !connection.fits()) return answerNow(name, tooMany(), reply);
        connection.waiting++;
        inOrder(connection, async () => {
          const answered = await measure(name, () => answer(data));
          connection.waiting--;
          reply(answered);
        });
      });
    }

    type Handle = (id: string) => Reply | Promise<Reply>;
    /** What a message does in each kind of place. */
    function inPlace(inGame: Handle, inRoom: Handle): Reply | Promise<Reply> {
      const { place } = connection;
      if (place === null) return failed("not_watching");
      return place.type === "game" ? inGame(place.id) : inRoom(place.id);
    }

    async function leaveRoom(code: string): Promise<Reply> {
      const reply = await rooms.leave(personId, code);
      // While playing it only gives up, so they still watch the room.
      if (reply.ok && !(await rooms.messagesFor(personId, code))) connection.place = null;
      return reply;
    }

    async function actInRoom(code: string, action: PlayerAction): Promise<Reply> {
      if (action.type === "guess") {
        // With turns, each wrong guess already costs one.
        const isCall = (await rooms.messagesFor(personId, code))?.room.settings.callMode;
        if (isCall && !rates.guess()) return tooMany();
      }
      return rooms.act(personId, code, action);
    }

    on("watch", toServerSchemas.watch, async (sent) => {
      const isGame = "gameId" in sent;
      const reply = await (isGame ? games.watch(personId, sent.gameId) : watchRoom(connection, sent.roomCode));
      if (!reply.ok) return reply;
      // Before loading it, so that no change is missed.
      connection.place = isGame ? { type: "game", id: sent.gameId } : { type: "room", id: sent.roomCode };
      const isThere = await sendPlace(connection);
      await stopCounting(connection);
      return isThere ? reply : failed(isGame ? "game_not_found" : "room_not_found");
    });
    on("act", toServerSchemas.act, ({ action }) => {
      if (textOf(action) !== null && !rates.text()) return tooMany();
      return inPlace(
        (id) => games.act(personId, id, action),
        (code) => actInRoom(code, action),
      );
    });
    on("leave", toServerSchemas.leave, () => inPlace((id) => games.leave(personId, id), leaveRoom));
    for (const name of ["start", "rematch"] as const) {
      on(name, toServerSchemas[name], () => inPlace(notAvailable, (code) => rooms[name](personId, code)));
    }
    on("report", toServerSchemas.report, ({ messageId, reason = null }) =>
      // One answer against the AI, and a whole game with a friend.
      inPlace(
        (id) => (messageId ? games.report(personId, id, messageId, reason) : notAvailable()),
        (code) => (messageId ? notAvailable() : rooms.report(personId, code, reason)),
      ),
    );
    on("rivalChoice", toServerSchemas.rivalChoice, ({ choice }) =>
      inPlace((id) => games.chooseRival(personId, id, choice), notAvailable),
    );
    (socket as Socket).onAny((name: string, ...sent: unknown[]) => {
      if (Object.hasOwn(toServerSchemas, name)) return;
      answerNow("unknown", connection.fits() ? failed("invalid_request") : tooMany(), parts(sent).reply);
    });
  }

  io.on("connection", (socket) => {
    const person = people.get(socket.request);
    if (!person) return;
    const connection: Connection = {
      socket,
      personId: person.id,
      arrival: null,
      place: null,
      countedIn: new Set(),
      answered: Promise.resolve(),
      waiting: 0,
      fits: createRate(MAX_MESSAGES, MESSAGES_MS, now),
    };
    connections.add(connection);
    socket.on("disconnect", () => forget(connection));
    // Without this, Socket.IO writes the text of the error in the console. It cuts the connection by itself.
    socket.on("error", () => undefined);
    receive(connection);
    announce(connection).catch(() => {
      // Nothing works without Redis. The browser tries again by itself.
      socket.conn.close();
    });
  });

  const watching = ({ type, id }: Place) =>
    [...connections].filter(({ place }) => place?.type === type && place.id === id);

  announcements.listen({
    changed(place) {
      // Who has just left it isn't told.
      for (const connection of watching(place)) void sendPlace(connection);
    },
    closed(place) {
      for (const connection of watching(place)) {
        connection.place = null;
        connection.socket.emit("closed", { reason: "room_closed" });
      }
    },
    connected(other) {
      for (const { socket, arrival } of connections) {
        // One without an arrival is newer, and its own announcement comes later.
        if (arrival?.personId !== other.personId || arrival.connectionId === other.connectionId) continue;
        if (isOlder(arrival, other)) {
          socket.emit("closed", { reason: "opened_elsewhere" });
          socket.disconnect(true);
        } else {
          // The server of the older one may have missed this one.
          void announceAgain(arrival);
        }
      }
    },
    isBack() {
      for (const connection of connections) {
        // The others may have missed it. They answer with a newer one, if this server missed that.
        if (connection.arrival) void announceAgain(connection.arrival);
        inOrder(connection, async () => {
          await watchAgain(connection);
          await stopCounting(connection);
          if (!(await sendPlace(connection))) connection.socket.emit("closed", { reason: "lost" });
        });
      }
      for (const connection of leaving) inOrder(connection, () => sayGoodbye(connection));
    },
  });

  return {
    /** How many are open here now. */
    count: () => connections.size,

    /**
     * Cuts the connections, so the browsers go to another server. Waits until what they sent is saved, and
     * their rooms know that they are away.
     */
    async close(): Promise<void> {
      isClosing = true;
      // `io.close()` would also close the app, which has requests to answer.
      io.engine.close();
      connections.forEach(forget);
      await Promise.all([...leaving].map(({ answered }) => answered));
    },
  };
}
