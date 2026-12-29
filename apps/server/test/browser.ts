import type { PlayerAction } from "@whox-that/core/game";
import {
  gamePlaceSchema,
  type GameMessage,
  meSchema,
  type Reply,
  replySchema,
  toBrowserSchemas,
} from "@whox-that/core/protocol";
import { io, type ManagerOptions, type Socket, type SocketOptions } from "socket.io-client";
import { expect, vi } from "vitest";
import { nextAction } from "../src/games/testing";
import type { Server } from "./servers";

type Address = Pick<Server, "address">;

const opened: Socket[] = [];
export function closeBrowsers() {
  for (const socket of opened.splice(0)) socket.disconnect();
}

/** Connects as a browser does, and stays until the test ends. */
export function openSocket({ address }: Address, options: Partial<ManagerOptions & SocketOptions> = {}) {
  const socket = io(address, {
    transports: ["websocket"],
    forceNew: true,
    reconnectionDelay: 100,
    reconnectionDelayMax: 200,
    ...options,
  });
  opened.push(socket);
  return socket;
}

/** Any message, also a wrong one. Only accepts a reply of the protocol. */
export async function send(socket: Socket, name: string, ...data: unknown[]): Promise<Reply> {
  return replySchema.parse(await socket.timeout(5_000).emitWithAck(name, ...data));
}

/** What `run` waits for, with an event or two instead of a fixed time. */
export const until = <T>(run: () => T | Promise<T>, timeout = 10_000) => vi.waitFor(run, { timeout, interval: 10 });

/** A person with a browser. Fails if something that arrives isn't a message of the protocol. */
export class Browser {
  cookie = "";
  readonly games: GameMessage[] = [];
  readonly closed: string[] = [];
  readonly wrong: string[] = [];
  /** All the texts that went to the server or came from it in the chat. */
  readonly texts = new Set<string>();
  socket!: Socket;

  get game(): GameMessage {
    const last = this.games.at(-1);
    if (!last) throw new Error("No game has arrived");
    return last;
  }

  async me(server: Address) {
    const response = await fetch(`${server.address}/api/me`, { headers: { cookie: this.cookie } });
    return meSchema.parse(await response.json());
  }

  async newGame(server: Address, previousGameId?: string): Promise<string> {
    const response = await fetch(`${server.address}/api/games`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: this.cookie, origin: server.address },
      body: JSON.stringify({ opponent: "simple", language: "en", previousGameId }),
    });
    expect(response.status).toBe(200);
    this.cookie = response.headers.get("set-cookie")!.split(";", 1)[0]!;
    return gamePlaceSchema.parse(await response.json()).gameId;
  }

  async connect(server: Address): Promise<Socket> {
    const socket = openSocket(server, { extraHeaders: { cookie: this.cookie, origin: server.address } });
    socket.onAny((name: keyof typeof toBrowserSchemas, message: unknown) => {
      const { success, error } = toBrowserSchemas[name]?.safeParse(message) ?? {};
      if (!success) this.wrong.push(`${name}: ${error?.message}`);
      else if (name === "closed") this.closed.push((message as { reason: string }).reason);
      else this.receive(message as GameMessage);
    });
    this.socket = socket;
    await until(() => expect(socket.connected).toBe(true));
    return socket;
  }

  private receive(game: GameMessage) {
    this.games.push(game);
    for (const message of game.messages) if ("text" in message) this.texts.add(message.text);
  }

  async watch(gameId: string) {
    expect(await send(this.socket, "watch", { gameId })).toEqual({ ok: true });
  }

  /** A new game, connected and watching it. */
  async enter(server: Address): Promise<string> {
    const gameId = await this.newGame(server);
    await this.connect(server);
    await this.watch(gameId);
    return gameId;
  }

  async act(action: PlayerAction) {
    expect(await send(this.socket, "act", { action })).toEqual({ ok: true });
  }

  /** Waits for a view where the rival has nothing to do, after the version of the last one. */
  async settled(after = -1, timeout?: number): Promise<GameMessage> {
    return until(() => {
      expect(this.game.version).toBeGreaterThan(after);
      expect(this.game.rivalTyping).toBe(false);
      return this.game;
    }, timeout);
  }

  /** Plays until the game is as the test wants. */
  async playUntil(isEnough: (game: GameMessage) => boolean, random: () => number = Math.random) {
    await until(() => this.game);
    while (!isEnough(await this.settled())) {
      const { version } = this.game;
      await this.act(nextAction(this.game, random));
      await until(() => expect(this.game.version).toBeGreaterThan(version));
    }
    return this.game;
  }

  /** Its own turn, before the question. */
  untilMyTurn = () => this.playUntil(({ view }) => view.phase === "asking");
}
