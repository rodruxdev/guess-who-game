import { type Character, type CharacterSetAdapter, namesFor } from "@whox-that/core/characters";
import { createGame, type PlayerAction, viewFor } from "@whox-that/core/game";
import type { GameMessage, RoomMessage } from "@whox-that/core/protocol";
import { createScriptedRival, type Rival } from "@whox-that/core/rival";
import { CAST, createSeededRandom, groupsTruth, understandQuestion } from "@whox-that/core/rival/testing";
import type { SocketLike } from "./connection";
import {
  createGameSession,
  type GameSession,
  type GameSessionOptions,
  type SaveStorage,
  type SessionSnapshot,
} from "./index";

export class MemoryStorage implements SaveStorage {
  readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => void this.items.set(key, value);
  removeItem = (key: string) => void this.items.delete(key);
}

export const adapterFor = (
  characters: readonly Character[] = CAST,
  changes: Partial<CharacterSetAdapter> = {},
): CharacterSetAdapter => ({
  loadSet: () => Promise.resolve({ id: "test", name: "Test", characters: [...characters] }),
  resolvePictures: (drawn) => Promise.resolve({ characters: [...drawn], failures: [] }),
  ...changes,
});

export const instantRival = (seed = 1): Rival =>
  createScriptedRival({ random: createSeededRandom(seed), wait: () => Promise.resolve() });

export function newSession(options: Partial<GameSessionOptions> = {}): GameSession {
  return createGameSession({
    adapter: adapterFor(),
    rival: instantRival(),
    language: "en",
    random: createSeededRandom(1),
    now: () => 1_000,
    storage: new MemoryStorage(),
    ...options,
  });
}

/** Waits for the session to stop changing by itself, without timers. */
export function settled(session: GameSession): Promise<SessionSnapshot> {
  return new Promise((resolve) => {
    const isBusy = ({ rivalTyping, status, error }: SessionSnapshot) =>
      rivalTyping || (status === "loading" && error === null);
    if (!isBusy(session.getSnapshot())) return resolve(session.getSnapshot());
    const unsubscribe = session.subscribe(() => {
      if (isBusy(session.getSnapshot())) return;
      unsubscribe();
      resolve(session.getSnapshot());
    });
  });
}

/** Plays an action that must be accepted and waits for the rival. */
export async function act(session: GameSession, action: PlayerAction): Promise<SessionSnapshot> {
  const result = session.act(action);
  if (!result.ok) throw new Error(`${action.type} rejected: ${result.rejection.code}`);
  return settled(session);
}

/** A game past choosing, with the wanted side to play first. */
export async function startedSession(
  first: "player" | "rival",
  options: Partial<GameSessionOptions> = {},
): Promise<GameSession> {
  for (let seed = 1; seed < 50; seed++) {
    const session = newSession({ random: createSeededRandom(seed), ...options });
    await session.start();
    if (session.getSnapshot().view?.firstTurn !== first) continue;
    await act(session, { type: "choose", character: CAST[0]!.id });
    return session;
  }
  throw new Error("No seed gives the first turn to that side");
}

const QUESTIONS: [string, (character: Character) => boolean | null][] = (
  [
    ["Is it female?", "gender", "female"],
    ["Is it human?", "kind", "human"],
    ["Is it a teenager?", "ageGroup", "teen"],
    ["Is it an adult?", "ageGroup", "adult"],
    ["Is it elderly?", "ageGroup", "elder"],
    ["Is it bald?", "hairPresent", "no"],
    ["Does it have black hair?", "hairColor", "black"],
    ["Does it have brown hair?", "hairColor", "brown"],
    ["Does it have gray hair?", "hairColor", "gray"],
    ["Does it have white hair?", "hairColor", "white"],
    ["Does it have a beard?", "facialHair", "yes"],
    ["Does it have blue eyes?", "eyeColor", "blue"],
    ["Does it have golden eyes?", "eyeColor", "gold"],
    ["Does it have green eyes?", "eyeColor", "green"],
    ["Is it from the Fire Nation?", "home", "fire-nation"],
    ["Is it from the Earth Kingdom?", "home", "earth-kingdom"],
    ["Is it from the Water Tribe?", "home", "water-tribe"],
    ["Is it from the Air Nomads?", "home", "air-nomads"],
    ["Can it bend fire?", "abilities", "firebending"],
    ["Can it bend water?", "abilities", "waterbending"],
    ["Can it bend earth?", "abilities", "earthbending"],
    ["Can it bend air?", "abilities", "airbending"],
    ["Is it an Avatar?", "roles", "avatar"],
    ["Is it in Team Avatar?", "groups", "team-avatar"],
  ] as const
).map(([text, attribute, value]) => [
  text,
  ({ attributes }) => {
    const own = attributes[attribute];
    if (own === "unknown") return null;
    return typeof own === "string" ? own === value : own.includes(value);
  },
]);

/**
 * A plain player: asks any question that can rule someone out, lowers what the
 * answer excludes, and answers from the character data, with a few mistakes.
 */
export async function playFullGame(session: GameSession, random: () => number) {
  const asked = new Set<string>();
  const clues: ((character: Character) => boolean)[] = [];
  const wrong = new Set<string>();
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

  await settled(session);
  for (let step = 0; step < 1_000; step++) {
    const { view, characters, error } = session.getSnapshot();
    if (error || !view) throw new Error(`Stopped: ${error?.code}`);
    if (view.phase === "ended") return session.getSnapshot();
    const possible = characters.filter(
      (character) => !wrong.has(character.id) && clues.every((fits) => fits(character)),
    );
    const guess = async () => {
      const character = pick(possible.length > 0 ? possible : characters).id;
      wrong.add(character);
      await act(session, { type: "guess", character });
    };
    const question = view.history.filter((entry) => entry.type === "question").at(-1);

    if (view.phase === "choosing") {
      await act(session, { type: "choose", character: pick(characters).id });
    } else if (view.phase === "asking") {
      const useful = QUESTIONS.filter(([text, fits]) => {
        const truths = new Set(possible.map(fits));
        return !asked.has(text) && truths.has(true) && truths.has(false);
      });
      if (possible.length < 2 || useful.length === 0) await guess();
      else {
        const [text] = pick(useful);
        asked.add(text);
        await act(session, { type: "ask", text });
      }
    } else if (view.phase === "reviewing") {
      const fits = QUESTIONS.find(([text]) => text === question?.text)![1];
      const isYes = question!.answers.at(-1)!.startsWith("Yes");
      clues.push((character) => fits(character) !== !isYes);
      await act(session, { type: "accept" });
    } else if (view.phase === "lowering") {
      for (const [position, { character, down }] of view.own.cards.entries()) {
        const isOut = !possible.some(({ id }) => id === character);
        if (isOut && !down && possible.length > 0) {
          await act(session, { type: "setCard", position, down: true });
        }
      }
      if (session.getSnapshot().view?.own.upCount === 1) await guess();
      else await act(session, { type: "endTurn" });
    } else {
      const own = characters.find(({ id }) => id === view.own.secret)!;
      const { meaning } = understandQuestion(question!.text, "en");
      const truth = meaning.type === "claims" ? groupsTruth(own, meaning.groups) : null;
      // A person can often tell from the picture what the data doesn't say.
      const known = truth ?? (random() < 0.5 ? random() < 0.5 : null);
      if (known === null) await act(session, { type: "dontKnow" });
      else {
        const said = random() < 0.03 ? !known : known;
        await act(session, { type: "answer", text: said ? "Yes" : "No" });
      }
    }
  }
  throw new Error("The game didn't finish");
}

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
  settings: { language: "en", timerMinutes: null, callMode: false },
  state: "choosing",
  gameId: "game-1",
  player: PERSON,
  rival: { ...PERSON, name: "Ana" },
  admin: "player",
  adminChangeAt: null,
  closesAt: null,
  ...changes,
});
