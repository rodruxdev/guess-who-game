import { type Character, type CharacterSetAdapter, namesFor } from "@whox-that/core/characters";
import { createGame, viewFor } from "@whox-that/core/game";
import type { GameMessage, RoomMessage } from "@whox-that/core/protocol";
import { CAST } from "@whox-that/core/rival/testing";
import type { SocketLike } from "./connection";
import type { Fetch, Me } from "./requests";

export const adapterFor = (
  characters: readonly Character[] = CAST,
  changes: Partial<CharacterSetAdapter> = {},
): CharacterSetAdapter => ({
  loadSet: () => Promise.resolve({ id: "test", name: "Test", characters: [...characters] }),
  resolvePictures: (drawn) => Promise.resolve({ characters: [...drawn], failures: [] }),
  ...changes,
});

interface Sent {
  readonly name: string;
  readonly data: unknown;
  readonly answer: (reply: unknown) => void;
  readonly fail: () => void;
}

/** A socket without a network, which behaves as the one of Socket.IO. The test is the server. */
export class FakeSocket implements SocketLike {
  connected = false;
  active = false;
  /** How many times it was told to connect. */
  attempts = 0;
  /** Everything that the page has sent. */
  readonly sent: Sent[] = [];
  private readonly listeners = new Map<string, (sent: unknown) => void>();

  connect(): void {
    this.attempts++;
    this.active = true;
  }

  disconnect(): void {
    this.active = false;
    this.lose();
  }

  on(name: string, listener: (sent: unknown) => void): void {
    this.listeners.set(name, listener);
  }

  timeout(ms: number) {
    return {
      emitWithAck: (name: string, data: unknown) =>
        new Promise<unknown>((resolve, reject) => {
          const timer = setTimeout(() => fail(), ms);
          const answer = (reply: unknown) => {
            clearTimeout(timer);
            resolve(reply);
          };
          const fail = () => {
            clearTimeout(timer);
            reject(new Error("No reply"));
          };
          this.sent.push({ name, data, answer, fail });
        }),
    };
  }

  open(): void {
    this.connected = true;
    this.receive("connect");
  }

  /** While it is `active`, Socket.IO connects again by itself: the test calls `open`. */
  lose(): void {
    if (!this.connected) return;
    this.connected = false;
    this.receive("disconnect");
    this.sent.forEach(({ fail }) => fail());
  }

  receive(name: string, message?: unknown): void {
    this.listeners.get(name)?.(message);
  }

  /** To the last message of the page. */
  reply(reply: unknown): void {
    this.sent.at(-1)!.answer(reply);
  }
}

/** The HTTP side of the same server. */
export class FakeHttp {
  /** Everything that the page has asked for. Without a body, it is a GET. */
  readonly sent: { path: string; body?: unknown; answer: (response: Response) => void; fail: () => void }[] = [];

  readonly fetch: Fetch = (path, { body }) =>
    new Promise((resolve, reject) =>
      this.sent.push({
        path,
        ...(typeof body === "string" && { body: JSON.parse(body) as unknown }),
        answer: resolve,
        fail: () => reject(new TypeError("Failed to fetch")),
      }),
    );

  /** To the last request of the page. */
  answer(body: unknown, status = 200): void {
    this.sent.at(-1)!.answer(Response.json(body, { status }));
  }
}

export const guest = (returnTo: Me["returnTo"] = null): Me => ({
  type: "guest",
  name: null,
  aiGamesLeft: 1,
  returnTo,
  signIn: [],
  totals: null,
});

const NO_GAMES = { wins: 0, losses: 0, draws: 0 };
/** Of an account that signed in with a link, so it has no name. */
export const account = (changes: Partial<Me> = {}): Me => ({
  ...guest(),
  type: "account",
  aiGamesLeft: 3,
  signIn: ["email"],
  totals: { simple: NO_GAMES, ai: NO_GAMES, friend: NO_GAMES },
  ...changes,
});

export const gameMessage = (changes: Partial<GameMessage> = {}): GameMessage => {
  const cast = { characters: CAST.map(({ id }) => id), names: namesFor(CAST) };
  return {
    id: "game-1",
    version: 1,
    sentAt: 0,
    language: "en",
    characters: CAST,
    view: viewFor(createGame({ ...cast, mode: "ai", aiSide: "rival" }, () => 0), "player"),
    messages: [],
    rival: { type: "simple" },
    rivalTyping: false,
    hasAiAnswers: false,
    summary: null,
    ...changes,
  };
};

const PERSON = { name: null, connected: true, hasChosen: false, wantsRematch: false };

export const roomMessage = (changes: Partial<RoomMessage> = {}): RoomMessage => ({
  code: "AB2XYZ",
  version: 1,
  sentAt: 0,
  settings: { timerMinutes: null, callMode: false },
  state: "choosing",
  gameId: "game-1",
  player: PERSON,
  rival: { ...PERSON, name: "koala" },
  admin: "player",
  adminChangeAt: null,
  closesAt: null,
  ...changes,
});
