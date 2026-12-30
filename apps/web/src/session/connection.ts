import {
  type GameMessage,
  type Reply,
  replySchema,
  type RoomMessage,
  toBrowserSchemas,
  type ToServer,
} from "@whox-that/core/protocol";
import { io as openWithSocketIo } from "socket.io-client";
import type { z } from "zod";
import { createPublisher } from "./publisher";
import type { ErrorReport } from "./types";

/** OpenAI's check of a text can take 2 of these seconds. */
const REPLY_LIMIT_MS = 10_000;
const TRY_AGAIN_MS = 3_000;

/** A game by its id, or a room by its code, as the server wrote it. */
export type Place = Parameters<ToServer["watch"]>[0];

export type ClosedReason =
  | z.infer<typeof toBrowserSchemas.closed>["reason"]
  /** The person has nothing there, or no longer. */
  | "game_not_found"
  | "room_not_found"
  /** This page and the server have different versions, so only a reload helps. */
  | "new_version";

/** Immutable: the same object until something changes. */
export interface Watched {
  /** Null before the first `watch` and after `stop`. */
  readonly place: Place | null;
  /**
   * "none" when nothing is watched, also after `closed`. "connected" when the server has accepted the place, and
   * only then something can be sent. "lost" after any failure, while it tries again by itself.
   */
  readonly connection: "none" | "connecting" | "connected" | "lost";
  /** The last ones that arrived about this place. They stay after `closed`. */
  readonly room: RoomMessage | null;
  /** Null again when the room changes its game, until the new one arrives. */
  readonly game: GameMessage | null;
  /** When the last of them was sent, by the clock of the server, and arrived, by `performance.now()`. */
  readonly clock: { readonly sentAt: number; readonly receivedAt: number } | null;
  readonly closed: ClosedReason | null;
}

const NOTHING: Watched = { place: null, connection: "none", room: null, game: null, clock: null, closed: null };

/** `unreachable` is ours: there is no connection and nothing was sent, or nobody knows if the server did it. */
export type SendReply = Reply | { readonly ok: false; readonly error: { readonly code: "unreachable" } };
const UNREACHABLE: SendReply = { ok: false, error: { code: "unreachable" } };

/** `watch` isn't one of them, because the connection sends it by itself. */
export type SentName = Exclude<keyof ToServer, "watch">;

/** What this file uses of Socket.IO, so a test can have a socket without a network. */
export interface SocketLike {
  readonly connected: boolean;
  /** It is connected, or tries it by itself. */
  readonly active: boolean;
  connect(): unknown;
  disconnect(): unknown;
  on(name: string, listener: (sent: unknown) => void): unknown;
  timeout(ms: number): { emitWithAck(name: string, data: unknown): Promise<unknown> };
}
const OPTIONS = { transports: ["websocket"], autoConnect: false };

export interface ConnectionOptions {
  readonly report: (report: ErrorReport) => void;
  /** Default: the one of Socket.IO. */
  readonly io?: (options: typeof OPTIONS) => SocketLike;
}

/** The only file that knows Socket.IO. It watches one place at a time, and keeps the last that the server said. */
export function createConnection({ report, io = openWithSocketIo }: ConnectionOptions) {
  const socket = io(OPTIONS);
  let now = NOTHING;
  const { subscribe, getSnapshot, publish } = createPublisher(() => now);
  /** The last `watch`, until its reply. The replies to the ones before say nothing about now. */
  let asked: object | null = null;
  let tryingAgain: ReturnType<typeof setTimeout> | undefined;

  function change(changes: Partial<Watched>): void {
    now = { ...now, ...changes };
    publish();
  }

  function forgetTheAsked(): void {
    clearTimeout(tryingAgain);
    asked = null;
  }

  function lose(): void {
    if (now.connection !== "lost") change({ connection: "lost" });
  }

  function close(closed: ClosedReason): void {
    forgetTheAsked();
    now = { ...now, connection: "none", closed };
    // Connecting again would take the game back from the other browser, which would do the same.
    if (closed === "opened_elsewhere") socket.disconnect();
    publish();
  }

  function failToRead(message: ErrorReport["message"]): void {
    close("new_version");
    report({ code: "message_not_read", message });
  }

  async function deliver<Name extends keyof ToServer>(
    name: Name,
    data: Parameters<ToServer[Name]>[0],
  ): Promise<SendReply> {
    // Socket.IO would keep it, and send it before the next `watch`.
    if (!socket.connected) return UNREACHABLE;
    let sent: unknown;
    try {
      sent = await socket.timeout(REPLY_LIMIT_MS).emitWithAck(name, data);
    } catch {
      return UNREACHABLE;
    }
    const reply = replySchema.safeParse(sent);
    if (reply.success) return reply.data;
    failToRead(name);
    return UNREACHABLE;
  }

  /** Asks for everything about the place. */
  async function ask(place: Place): Promise<void> {
    forgetTheAsked();
    const current = (asked = {});
    const reply = await deliver("watch", place);
    if (asked !== current) return;
    asked = null;
    if (reply.ok) return change({ connection: "connected" });
    const { code } = reply.error;
    if (code === "game_not_found" || code === "room_not_found") return close(code);
    lose();
    // Without a connection, the next one asks again.
    if (socket.connected) tryingAgain = setTimeout(() => void ask(place), TRY_AGAIN_MS);
  }

  /** Asks for this place now, or when the connection opens. */
  function start(place: Place): void {
    forgetTheAsked();
    change({ place, connection: "connecting", closed: null });
    if (socket.connected) void ask(place);
    // One that is already trying asks by itself when it connects.
    else if (!socket.active) socket.connect();
  }

  function receive<T>(name: keyof typeof toBrowserSchemas, schema: z.ZodType<T>, handle: (message: T) => void): void {
    socket.on(name, (sent) => {
      if (now.connection === "none") return;
      const message = schema.safeParse(sent);
      if (message.success) handle(message.data);
      else failToRead(name);
    });
  }

  const clockOf = ({ sentAt }: RoomMessage | GameMessage) => ({ sentAt, receivedAt: performance.now() });

  receive("room", toBrowserSchemas.room, (room) => {
    const { place, game } = now;
    const isHere = place !== null && "roomCode" in place && place.roomCode === room.code;
    if (!isHere || room.version < (now.room?.version ?? 0)) return;
    change({ room, game: game?.id === room.gameId ? game : null, clock: clockOf(room) });
  });

  receive("game", toBrowserSchemas.game, (game) => {
    const id = now.place !== null && "gameId" in now.place ? now.place.gameId : now.room?.gameId;
    if (game.id !== id || game.version < (now.game?.version ?? 0)) return;
    change({ game, clock: clockOf(game) });
  });

  receive("closed", toBrowserSchemas.closed, ({ reason }) => {
    // It doesn't say which place. Before the reply to `watch` it may be the former one, so this asks again.
    if (reason !== "opened_elsewhere" && asked && now.place) void ask(now.place);
    else close(reason);
  });

  socket.on("connect", () => {
    if (now.place) void ask(now.place);
  });
  socket.on("connect_error", lose);
  socket.on("disconnect", () => {
    if (now.connection !== "none") lose();
    // It would connect again, and take the game from another browser where this person plays now.
    else if (socket.active) socket.disconnect();
  });

  return {
    /** For everything that changes in `getSnapshot`. Returns how to stop listening. */
    subscribe,
    getSnapshot,

    /**
     * Watches this place and no other, starting with nothing. Only with one that the server has just given, because
     * without its cookie the server refuses the connection.
     */
    watch(this: void, place: Place): void {
      now = NOTHING;
      start(place);
    },

    /** Asks for the same place again, also after `closed`. What had arrived stays until the next message. */
    watchAgain(this: void): void {
      if (now.place) start(now.place);
    },

    /**
     * Never fails: it gives a code. After `unreachable` the server may have done it, so this asks for the place
     * again, and the next `game` says what happened.
     */
    async send<Name extends SentName>(this: void, name: Name, data: Parameters<ToServer[Name]>[0]): Promise<SendReply> {
      const { place, connection } = now;
      if (!place || connection !== "connected") return UNREACHABLE;
      const reply = await deliver(name, data);
      const isUnsure = !reply.ok && (reply.error.code === "unreachable" || reply.error.code === "not_watching");
      if (isUnsure && now.place === place && now.connection === "connected") {
        lose();
        void ask(place);
      }
      return reply;
    },

    /** Closes the connection. The game or the room waits in the server, because this isn't the message `leave`. */
    stop(this: void): void {
      forgetTheAsked();
      now = NOTHING;
      socket.disconnect();
      publish();
    },

    /**
     * What time it is in the server, to compare with its deadlines. Null before the first message about the place,
     * when there is no deadline either. It never uses the clock of the computer, which can be wrong.
     */
    serverNow(this: void): number | null {
      const { clock } = now;
      return clock && clock.sentAt + (performance.now() - clock.receivedAt);
    },
  };
}

export type Connection = ReturnType<typeof createConnection>;
