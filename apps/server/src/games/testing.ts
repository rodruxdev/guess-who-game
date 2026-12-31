import type { Character, CharacterSetAdapter } from "@whox-that/core/characters";
import type { PlayerAction } from "@whox-that/core/game";
import { type GameMessage, toBrowserSchemas } from "@whox-that/core/protocol";
import { createScriptedRival, type Rival } from "@whox-that/core/rival";
import { CAST, createSeededRandom, groupsTruth, understandQuestion } from "@whox-that/core/rival/testing";
import { expect, vi } from "vitest";
import { createAnswerReporter, decrypt, type Entry, type Report, reportContentSchema } from "../records";
import type { AiBudget, AiCall, NewAi } from "./ai";
import { createCards } from "./cards";
import type { Game } from "./game";
import { createGames, type Games, type GamesOptions } from "./games";
import type { Log } from "./log";
import type { GameStore, GameWork, HandOver, Place, Plan, Work, WorkStore } from "./store";

/** Keeps values with their work and their people, as text, as Redis does. */
export class MemorySaved<Value extends { readonly version: number }, Type extends string> implements WorkStore<Type> {
  private readonly values = new Map<string, { text: string; deleteAt: number }>();
  /** When each work is due, by "type:id". */
  readonly work = new Map<string, number>();
  private readonly servers: ((due: number) => void)[] = [];
  /** All the entries that were saved. */
  readonly outbox: Entry[] = [];
  /** Runs before each save, for a test that needs something to happen in between. */
  beforeSave: () => Promise<unknown> = () => Promise.resolve();

  /** Games and rooms share `places`, if a test has both. */
  constructor(protected readonly places = new Map<string, Place>()) {}

  protected read(id: string): Value | null {
    const saved = this.values.get(id);
    return saved && saved.deleteAt > Date.now() ? (JSON.parse(saved.text) as Value) : null;
  }

  private nextDue = () => Math.min(...this.work.values());

  tell = (due: number) => this.servers.forEach((tell) => tell(due));

  onSoonerWork = (tell: (due: number) => void) => void this.servers.push(tell);

  protected planWork(name: string, due: number) {
    const next = this.nextDue();
    this.work.set(name, due);
    if (due < next) this.tell(due);
  }

  private write(id: string, value: Value, { deleteAt, work, entries = [] }: Plan<Type>) {
    this.values.set(id, { text: JSON.stringify(value), deleteAt });
    this.outbox.push(...entries);
    for (const [type, due] of Object.entries(work) as [Type, number | null][]) {
      if (due === null) this.work.delete(`${type}:${id}`);
      else this.planWork(`${type}:${id}`, due);
    }
  }

  protected writeNew(place: Place, value: Value, personId: string, previous: Place | null, plan: Plan<Type>): boolean {
    if (this.read(place.id) || this.places.get(personId)?.id !== previous?.id) return false;
    this.places.set(personId, place);
    this.write(place.id, value, plan);
    return true;
  }

  protected async writeNext(id: string, value: Value, plan: Plan<Type>): Promise<boolean> {
    await this.beforeSave();
    if (this.read(id)?.version !== value.version - 1) return false;
    this.write(id, value, plan);
    return true;
  }

  protected async writeHandedOver(place: Place, value: Value, plan: Plan<Type>, { from, to, previous }: HandOver): Promise<boolean> {
    await this.beforeSave();
    if (this.places.get(from)?.id !== place.id || this.places.get(to)?.id !== previous?.id) return false;
    if (this.read(place.id)?.version !== value.version - 1) return false;
    this.write(place.id, value, plan);
    this.places.delete(from);
    this.places.set(to, place);
    return true;
  }

  protected erase(id: string) {
    this.values.delete(id);
    for (const name of this.work.keys()) if (name.endsWith(`:${id}`)) this.work.delete(name);
    for (const [personId, place] of this.places) if (place.id === id) this.places.delete(personId);
  }

  load = (id: string) => Promise.resolve(this.read(id));

  placeOf = (personId: string) => Promise.resolve(this.places.get(personId) ?? null);

  takeWork = (now: number, until: number) => {
    const due = [...this.work].filter(([, at]) => at <= now).map(([name]) => name);
    due.forEach((name) => this.work.set(name, until));
    const work = due.map((name) => {
      const [type, id] = name.split(":") as [Type, string];
      return { type, id };
    });
    return Promise.resolve({ work, nextDue: this.nextDue() });
  };
}

export class MemoryStore extends MemorySaved<Game, GameWork> implements GameStore {
  create = (game: Game, previous: Place | null, plan: Plan<GameWork>) =>
    Promise.resolve(this.writeNew({ type: "game", id: game.id }, game, game.personId, previous, plan));

  save = (game: Game, plan: Plan<GameWork>) => this.writeNext(game.id, game, plan);

  handOver = (game: Game, plan: Plan<GameWork>, handOver: HandOver) =>
    this.writeHandedOver({ type: "game", id: game.id }, game, plan, handOver);

  moveWork = ({ type, id }: Work<GameWork>, due: number) => {
    if (this.work.has(`${type}:${id}`)) this.planWork(`${type}:${id}`, due);
    return Promise.resolve();
  };
}

export const adapterWith = (changes: Partial<CharacterSetAdapter> = {}): CharacterSetAdapter => ({
  loadSet: () => Promise.resolve({ id: "test", name: "Test", characters: [...CAST] }),
  resolvePictures: (cards) => Promise.resolve({ characters: [...cards], failures: [] }),
  ...changes,
});

export const instantRival = (seed = 1): Rival =>
  createScriptedRival({ random: createSeededRandom(seed), wait: () => Promise.resolve() });

const REPORTS_KEY = Buffer.alloc(32, "k");
export const contentOf = ({ id, text }: Report) =>
  reportContentSchema.parse(JSON.parse(decrypt(REPORTS_KEY, id, text)));

/** Counts as Redis does, but forever. */
export class MemoryBudget implements AiBudget {
  /** The highest total that it has had. */
  highest = 0;
  constructor(public total = 0) {}
  spent = () => Promise.resolve(this.total);
  reserve: AiBudget["reserve"] = (most, limit) => {
    if (this.total + most > limit) return Promise.resolve({ total: this.total, reserve: null });
    this.total += most;
    this.highest = Math.max(this.highest, this.total);
    const settle = (cost: number) => Promise.resolve(void (this.total += cost - most));
    return Promise.resolve({ total: this.total, reserve: { settle } });
  };
}

export const CALL: AiCall = {
  model: "test",
  promptVersion: "1",
  tokens: { input: 100, output: 10 },
  costUsd: 0.25,
  mostUsd: 0.5,
  result: "ok",
};

/**
 * An AI that plays as this rival, and makes one call each time, after its reserve. A failure of the rival is one of the call.
 * As the real one, it checks nothing after the end if there were no questions.
 */
export const aiLike =
  (rival: Rival): NewAi =>
  ({ reserve, onCall }) => {
    const withCall =
      (job: keyof Rival): Rival[typeof job] =>
      async (context) => {
        if (job === "findMismatches" && context.view.history.length === 0) return [];
        await reserve([CALL.mostUsd]);
        try {
          const reply = await rival[job](context);
          onCall(CALL);
          return reply;
        } catch (error) {
          onCall({ ...CALL, tokens: null, costUsd: null, result: "no_connection" });
          throw error;
        }
      };
    return { answer: withCall("answer"), playTurn: withCall("playTurn"), findMismatches: withCall("findMismatches") };
  };

/** What games and rooms need, with everything that they log and deliver. */
export function newParts(random = createSeededRandom(1), adapter = adapterWith()) {
  const logs: object[] = [];
  const delivered: Entry[] = [];
  const log: Log = {
    error: (details, message) => void logs.push({ ...details, message }),
    warn: (details, message) => void logs.push({ level: "warn", ...details, message }),
  };
  const shared = { now: Date.now, random, log };
  const deliver = (entries: readonly Entry[]) => void delivered.push(...entries);
  return { logs, delivered, parts: { ...shared, deliver, cards: createCards({ adapter, ...shared }) } };
}

/** The part of a server that runs games, with everything it logs and delivers. */
export function newGames({
  adapter,
  random,
  ...options
}: Partial<Omit<GamesOptions, "cards">> & { adapter?: CharacterSetAdapter } = {}) {
  const { logs, delivered, parts } = newParts(random, adapter);
  const games = createGames({
    store: new MemoryStore(),
    rival: instantRival(),
    ai: null,
    budget: new MemoryBudget(),
    aiLimits: { newGames: 1_000_000_000, calls: 2_000_000_000 },
    giveBack: () => Promise.resolve(),
    newReport: createAnswerReporter(REPORTS_KEY),
    ...parts,
    ...options,
  });
  return { games, logs, delivered };
}

/** What the person receives, only if the browser would accept it. */
export async function seen(games: Games, personId: string, id: string): Promise<GameMessage> {
  return toBrowserSchemas.game.parse(await games.messageFor(personId, id));
}

/** Waits until the rival has nothing left to do. */
export const settled = (games: Games, personId: string, id: string) =>
  vi.waitFor(
    async () => {
      const message = await seen(games, personId, id);
      expect(message.rivalTyping).toBe(false);
      return message;
    },
    { interval: 1 },
  );

export async function act(games: Games, personId: string, id: string, action: PlayerAction) {
  expect(await games.act(personId, id, action)).toEqual({ ok: true });
  return settled(games, personId, id);
}

/** A game past choosing, with the wanted side to play first. */
export async function startedGame(
  games: Games,
  personId: string,
  first: "player" | "rival",
  opponent: "ai" | "simple" = "simple",
  countedIn?: readonly string[],
) {
  for (let tries = 0; tries < 50; tries++) {
    const id = await games.start(personId, { language: "en", opponent, countedIn });
    if ((await seen(games, personId, id)).view.firstTurn !== first) continue;
    expect(await games.act(personId, id, { type: "choose", character: CAST[0]!.id })).toEqual({ ok: true });
    return id;
  }
  throw new Error("The first turn never goes to that side");
}

const QUESTIONS: [string, (character: Character) => boolean][] = [
  ["Is it female?", ({ attributes }) => attributes.gender === "female"],
  ["Does it have a beard?", ({ attributes }) => attributes.facialHair === "yes"],
  ["Does it have black hair?", ({ attributes }) => attributes.hairColor === "black"],
  ["Is it a teenager?", ({ attributes }) => attributes.ageGroup === "teen"],
];

/** What a plain player does next: a few questions, honest answers, and then only guesses. */
export function nextAction({ view, characters }: GameMessage, random: () => number): PlayerAction {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const questions = view.history.filter((entry) => entry.type === "question");
  const own = questions.filter(({ side }) => side === "player");
  if (view.phase === "choosing") return { type: "choose", character: pick(characters).id };
  if (view.phase === "asking") {
    const next = QUESTIONS[own.length];
    if (next) return { type: "ask", text: next[0] };
    return { type: "guess", character: pick(view.own.cards.filter(({ down }) => !down)).character };
  }
  if (view.phase === "reviewing") return { type: "accept" };
  if (view.phase === "lowering") {
    const fits = QUESTIONS[own.length - 1]![1];
    const isYes = own.at(-1)!.answers[0]!.startsWith("Yes");
    const position = view.own.cards.findIndex(
      ({ character, down }) => !down && fits(characters.find(({ id }) => id === character)!) !== isYes,
    );
    return position >= 0 && view.own.upCount > 1 ? { type: "setCard", position, down: true } : { type: "endTurn" };
  }
  const { meaning } = understandQuestion(questions.at(-1)!.text, "en");
  const secret = characters.find(({ id }) => id === view.own.secret)!;
  const truth = meaning.type === "claims" ? groupsTruth(secret, meaning.groups) : null;
  return truth === null ? { type: "dontKnow" } : { type: "answer", text: truth ? "Yes" : "No" };
}

/** The message without the 24 cards, which everyone knows, and without the person's own side and the guesses. */
function privatePart({ characters, view, messages, ...rest }: GameMessage) {
  const { own, history, ...others } = view;
  return {
    ...rest,
    cards: characters.length,
    upCount: own.upCount,
    view: others,
    history: history.filter(({ type }) => type !== "guess"),
    messages: messages.filter((message) => !JSON.stringify(message).includes("event.guessed")),
  };
}

/** Before the end, no message may name the rival's character. The last message tells which one it was. */
export function expectNoLeak(received: readonly GameMessage[]) {
  const last = received.at(-1)!;
  const id = last.summary?.secrets.rival;
  const name = last.characters.find((character) => character.id === id)?.name;
  if (!id || !name) throw new Error("The game hasn't ended");
  const before = received.filter(({ view }) => view.phase !== "ended");
  expect(before.length).toBeGreaterThan(3);
  for (const message of before) {
    const text = JSON.stringify(privatePart(message)).toLowerCase();
    expect(text).not.toContain(id.toLowerCase());
    expect(text).not.toContain(name.toLowerCase());
  }
}
