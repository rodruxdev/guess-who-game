import type { Server as HttpServer } from "node:http";
import { type Reply, type ToBrowser, type ToServer, toServerSchemas } from "@whox-that/core/protocol";
import { Server, type Socket } from "socket.io";
import type { z } from "zod";
import type { Games, Place } from "../games";
import { isSameHost } from "../http";
import type { Players } from "../players";
import type { Announcements, Arrival } from "./announcements";

/** More than enough for any message. A bigger one cuts the connection. */
const MAX_MESSAGE_BYTES = 16 * 1024;

export interface SocketsOptions {
  readonly server: HttpServer;
  readonly games: Games;
  readonly players: Players;
  readonly announcements: Announcements;
  readonly log: { error(details: object, message: string): void };
}

/** One person in one browser. */
interface Connection {
  readonly socket: Socket<ToServer, ToBrowser>;
  readonly personId: string;
  /** Null until the shared clock answers. */
  arrival: Arrival | null;
  /** What the person watches. */
  place: Place | null;
  /** The work for its messages, one after another, because the order of the actions matters. */
  answered: Promise<void>;
}

const failed = (code: Exclude<Extract<Reply, { ok: false }>["error"]["code"], "rejected">): Reply => ({
  ok: false,
  error: { code },
});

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
export function createSockets({ server, games, players, announcements, log }: SocketsOptions) {
  const connections = new Set<Connection>();
  let isClosing = false;

  const io = new Server<ToServer, ToBrowser>(server, {
    transports: ["websocket"],
    serveClient: false,
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
    allowRequest: ({ headers }, decide) =>
      decide(null, !isClosing && isSameHost(headers) && players.recognize(headers.cookie) !== null),
  });

  async function sendPlace(connection: Connection): Promise<void> {
    const { socket, personId, place } = connection;
    if (place === null) return;
    try {
      const message = await games.messageFor(personId, place.id);
      if (message) socket.emit("game", message);
      else if (connection.place === place) {
        connection.place = null;
        socket.emit("closed", { reason: "lost" });
      }
    } catch (err) {
      // When Redis comes back, every connection receives its game again.
      log.error({ err }, "A game wasn't sent");
    }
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

    /** Checks each message with its schema, and answers it when the ones before are answered. */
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
        connection.answered = connection.answered.then(async () => reply(await answer(data)));
      });
    }

    const inGame = (handle: (gameId: string) => Reply | Promise<Reply>) =>
      connection.place === null ? failed("not_watching") : handle(connection.place.id);

    on("watch", toServerSchemas.watch, async (place) => {
      if ("roomCode" in place) return failed("room_not_found");
      const reply = await games.watch(personId, place.gameId);
      if (!reply.ok) return reply;
      // Before loading the game, so that no change is missed.
      connection.place = { type: "game", id: place.gameId };
      await sendPlace(connection);
      return reply;
    });
    on("act", toServerSchemas.act, ({ action }) => inGame((id) => games.act(personId, id, action)));
    on("leave", toServerSchemas.leave, () => inGame((id) => games.leave(personId, id)));
    // For the AI and for games with a friend, which don't exist yet.
    for (const name of ["start", "report", "rematch", "rivalChoice"] as const) {
      on(name, toServerSchemas[name], () => inGame(() => failed("not_available")));
    }
    (socket as Socket).onAny((name: string, ...sent: unknown[]) => {
      if (!Object.hasOwn(toServerSchemas, name)) parts(sent).reply(failed("invalid_request"));
    });
  }

  io.on("connection", (socket) => {
    const person = players.recognize(socket.request.headers.cookie);
    if (!person) return;
    const connection: Connection = {
      socket,
      personId: person.id,
      arrival: null,
      place: null,
      answered: Promise.resolve(),
    };
    connections.add(connection);
    socket.on("disconnect", () => connections.delete(connection));
    // Without this, Socket.IO writes the text of the error in the console. It cuts the connection by itself.
    socket.on("error", () => undefined);
    receive(connection);
    announce(connection).catch(() => {
      // Nothing works without Redis. The browser tries again by itself.
      socket.conn.close();
    });
  });

  announcements.listen({
    changed({ type, id }) {
      for (const connection of connections) {
        if (connection.place?.type === type && connection.place.id === id) void sendPlace(connection);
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
        void sendPlace(connection);
      }
    },
  });

  return {
    /** Cuts the connections, so the browsers go to another server. Waits until what they sent is saved. */
    async close(): Promise<void> {
      isClosing = true;
      const answered = [...connections].map((connection) => connection.answered);
      // `io.close()` would also close the app, which has requests to answer.
      io.engine.close();
      await Promise.all(answered);
    },
  };
}
