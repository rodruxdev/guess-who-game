import { createHash, randomInt } from "node:crypto";
import type { PlayerAction } from "@whox-that/core/game";
import {
  errorBodySchema,
  gamePlaceSchema,
  type GameMessage,
  meSchema,
  type Reply,
  replySchema,
  type RoomMessage,
  roomPlaceSchema,
  toBrowserSchemas,
} from "@whox-that/core/protocol";
import type { Nickname } from "@whox-that/core/shared";
import { io, type ManagerOptions, type Socket, type SocketOptions } from "socket.io-client";
import { expect, vi } from "vitest";
import { nextAction } from "../src/games/testing";
import { killServers, type Server } from "./servers";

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

/**
 * Asks again every few milliseconds, until `run` doesn't fail. So `run` has to fail while there is nothing
 * yet: an `undefined` would end the wait.
 */
export const until = <T>(run: () => T | Promise<T>, timeout = 10_000) => vi.waitFor(run, { timeout, interval: 10 });

/** All the ones of this file, for `endAll`. */
const people: Browser[] = [];

/** A person with a browser. Keeps everything that arrives, for `endAll`. */
export class Browser {
  /** By their names, as the server wrote them. */
  private readonly cookies = new Map<string, string>();
  /** All the values that they have had. */
  private readonly cookieValues = new Set<string>();
  /** The address of their home. With only one for all the tests, they would go over its limits. */
  readonly network = ["10", ...Array.from({ length: 3 }, () => randomInt(256))].join(".");
  readonly games: GameMessage[] = [];
  readonly rooms: RoomMessage[] = [];
  readonly closed: string[] = [];
  readonly wrong: string[] = [];
  /** All the texts and the codes of the questions that were in the chat. */
  private readonly texts = new Set<string>();
  private readonly codes = new Set<string>();
  /** Their emails, and the secrets of their links. */
  private readonly links = new Set<string>();
  socket!: Socket;

  /** The nickname is only for friend rooms, where it is optional. */
  constructor(readonly nickname?: Nickname) {
    people.push(this);
  }

  get game(): GameMessage {
    const last = this.games.at(-1);
    if (!last) throw new Error("No game has arrived");
    return last;
  }

  /** With the same version as `game`, which arrives right after it. */
  get room(): RoomMessage {
    const last = this.rooms.at(-1);
    if (!last) throw new Error("No room has arrived");
    return last;
  }

  /** What nobody may find in the logs, or in what goes to Grafana. */
  get secrets(): string[] {
    // A shorter one, such as "No", is part of other words.
    const texts = [...this.texts].filter((text) => text.length > 3);
    const names = this.games.flatMap(({ characters }) => characters.map(({ name }) => name));
    const guest = this.cookies.get("guest");
    // How the server knows them.
    const id = guest && createHash("sha256").update(guest).digest("base64url");
    const own = [this.network, id, this.nickname].filter((value) => value !== undefined);
    return [...own, ...this.cookieValues, ...this.links, ...this.codes, ...texts, ...names];
  }

  /** What it sends in the header. */
  get cookie(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  /** What comes back from the server, also when it sends the browser to another address. */
  private keepCookies(response: Response) {
    for (const setCookie of response.headers.getSetCookie()) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(setCookie) ?? [];
      if (value === "") this.cookies.delete(name);
      else {
        this.cookies.set(name, value);
        this.cookieValues.add(value);
      }
    }
  }

  /** With what the proxy adds. */
  private get headers() {
    return { cookie: this.cookie, "x-forwarded-for": this.network };
  }

  async me(server: Address) {
    const response = await fetch(`${server.address}/api/me`, { headers: this.headers });
    this.keepCookies(response);
    return meSchema.parse(await response.json());
  }

  private async post({ address }: Address, path: string, body: object) {
    const response = await fetch(`${address}${path}`, {
      method: "POST",
      headers: { ...this.headers, "content-type": "application/json", origin: address },
      body: JSON.stringify(body),
    });
    this.keepCookies(response);
    return { status: response.status, body: await response.json() };
  }

  async askForLink(server: Address, email: string) {
    this.links.add(email);
    const body = { email, callbackURL: "/play", metadata: { language: "es" } };
    const { status } = await this.post(server, "/api/auth/sign-in/magic-link", body);
    expect(status).toBe(200);
  }

  /** Goes to a link of an email, and says where it ends. */
  async openLink(link: string): Promise<string | null> {
    this.links.add(new URL(link).searchParams.get("token")!);
    const response = await fetch(link, { headers: this.headers, redirect: "manual" });
    this.keepCookies(response);
    return response.headers.get("location");
  }

  async signOut(server: Address) {
    expect((await this.post(server, "/api/auth/sign-out", {})).status).toBe(200);
  }

  private askForGame(server: Address, opponent: "ai" | "simple", previousGameId?: string) {
    return this.post(server, "/api/games", { opponent, language: "en", previousGameId });
  }

  async newGame(server: Address, previousGameId?: string, opponent: "ai" | "simple" = "simple"): Promise<string> {
    const { status, body } = await this.askForGame(server, opponent, previousGameId);
    expect(status).toBe(200);
    return gamePlaceSchema.parse(body).gameId;
  }

  /** The error of a game against the AI that can't start. */
  async cantPlayAi(server: Address) {
    const { status, body } = await this.askForGame(server, "ai");
    return { status, code: errorBodySchema.parse(body).error.code };
  }

  /** Returns its code. */
  async newRoom(server: Address, settings: object = {}): Promise<string> {
    const room = { timerMinutes: null, callMode: false, nickname: this.nickname, ...settings };
    const { status, body } = await this.post(server, "/api/rooms", room);
    expect(status).toBe(200);
    const { roomCode } = roomPlaceSchema.parse(body);
    this.codes.add(roomCode);
    return roomCode;
  }

  private askToJoin(server: Address, code: string) {
    this.codes.add(code);
    return this.post(server, `/api/rooms/${code}/join`, { nickname: this.nickname });
  }

  async join(server: Address, code: string): Promise<void> {
    expect(await this.askToJoin(server, code)).toEqual({ status: 200, body: { roomCode: code } });
  }

  /** The error of a room where they can't enter. */
  async cantJoin(server: Address, code: string) {
    const { status, body } = await this.askToJoin(server, code);
    return { status, code: errorBodySchema.parse(body).error.code };
  }

  async connect(server: Address): Promise<Socket> {
    const socket = openSocket(server, { extraHeaders: { ...this.headers, origin: server.address } });
    socket.onAny((name: keyof typeof toBrowserSchemas, message: unknown) => {
      const { success, error } = toBrowserSchemas[name]?.safeParse(message) ?? {};
      if (!success) this.wrong.push(`${name}: ${error?.message}`);
      else if (name === "closed") this.closed.push((message as { reason: string }).reason);
      else if (name === "room") this.rooms.push(message as RoomMessage);
      else this.receive(message as GameMessage);
    });
    this.socket = socket;
    await until(() => expect(socket.connected).toBe(true));
    return socket;
  }

  private receive(game: GameMessage) {
    this.games.push(game);
    for (const message of game.messages) {
      if ("text" in message) this.texts.add(message.text);
      else if (message.key === "chat.question") this.texts.add(message.params.question);
    }
  }

  async watch(gameId: string) {
    expect(await send(this.socket, "watch", { gameId })).toEqual({ ok: true });
  }

  /** Connects and watches the room. After a reload, it is the same. */
  async open(server: Address, code: string) {
    await this.connect(server);
    expect(await send(this.socket, "watch", { roomCode: code })).toEqual({ ok: true });
  }

  /** A new game, connected and watching it. */
  async enter(server: Address, opponent?: "ai" | "simple"): Promise<string> {
    const gameId = await this.newGame(server, undefined, opponent);
    await this.connect(server);
    await this.watch(gameId);
    return gameId;
  }

  async act(action: PlayerAction) {
    expect(await send(this.socket, "act", { action })).toEqual({ ok: true });
  }

  /** The buttons of a friend room. */
  async press(name: "start" | "leave" | "report" | "rematch") {
    expect(await send(this.socket, name, {})).toEqual({ ok: true });
  }

  /** Waits for a view after this version where the rival has nothing to do. */
  async settled(after: number, timeout?: number): Promise<GameMessage> {
    return until(() => {
      expect(this.game.version).toBeGreaterThan(after);
      expect(this.game.rivalTyping).toBe(false);
      return this.game;
    }, timeout);
  }

  /** Plays until the game is as the test wants. */
  async playUntil(isEnough: (game: GameMessage) => boolean, random: () => number = Math.random) {
    let game = await this.settled(-1);
    while (!isEnough(game)) {
      await this.act(nextAction(game, random));
      game = await this.settled(game.version);
    }
    return game;
  }

  /** Its own turn, before the question. */
  untilMyTurn = () => this.playUntil(({ view }) => view.phase === "asking");
}

/** The character of the other side: the end of the game tells it, and a friend of this file knows it before. */
function secretOfRival(person: Browser, id: string): string | null {
  const ended = person.games.find((game) => game.id === id && game.summary !== null);
  if (ended?.summary) return ended.summary.secrets.rival;
  const ofOthers = people.filter((other) => other !== person).flatMap(({ games }) => games);
  return ofOthers.findLast((game) => game.id === id)?.view.own.secret ?? null;
}

/** All of a message but what may have the name: the 24 cards, the person's own side and the guesses. */
function hiddenPart({ characters, view: { own, history, ...view }, messages, ...rest }: GameMessage): object {
  return {
    ...rest,
    view,
    cards: [characters.length, own.upCount],
    history: history.filter(({ type }) => type !== "guess"),
    messages: messages.filter((message) => !JSON.stringify(message).includes("event.guessed")),
  };
}

/** Before the end of each game, nothing that this person received had the character of the other side. */
function expectNoEarlySecret(person: Browser) {
  for (const id of new Set(person.games.map((game) => game.id))) {
    const secret = secretOfRival(person, id);
    if (secret === null) continue;
    const games = person.games.filter((game) => game.id === id && game.view.phase !== "ended");
    const rooms = person.rooms.filter(({ gameId, state }) => gameId === id && state !== "ended");
    const cards = person.games.find((game) => game.id === id)!.characters;
    const { name } = cards.find((character) => character.id === secret)!;
    // The letters of a code could be a name by chance.
    for (const message of [...games.map(hiddenPart), ...rooms.map((room) => ({ ...room, code: "" }))]) {
      const text = JSON.stringify(message).toLowerCase();
      expect(text).not.toContain(secret.toLowerCase());
      expect(text).not.toContain(name.toLowerCase());
    }
  }
}

export function expectPrivate(logs: string) {
  for (const secret of new Set(people.flatMap(({ secrets }) => secrets))) expect(logs).not.toContain(secret);
  // Where the server, Redis and what receives the monitoring are.
  expect(logs).not.toContain("127.0.0.1");
}

/**
 * Closes everything, after the last test of a file. Whatever the tests did, all that arrived was right, nobody
 * learned a character too early, and no server failed or wrote anything private, not even one that died.
 */
export async function endAll() {
  closeBrowsers();
  const outputs = await killServers();
  expect(people.flatMap(({ wrong }) => wrong)).toEqual([]);
  people.forEach(expectNoEarlySecret);
  for (const { errors, logs } of outputs) {
    expect(errors).toBe("");
    expectPrivate(logs);
  }
}
