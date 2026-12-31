import { randomUUID } from "node:crypto";
import { namesFor } from "@whox-that/core/characters";
import {
  applyPlayerAction,
  CHARACTER_COUNT,
  createGame,
  createRematch,
  type PlayerAction,
  type Rejection,
  RESUME_HOURS,
} from "@whox-that/core/game";
import type { GameMessage, Reply } from "@whox-that/core/protocol";
import type { Rival } from "@whox-that/core/rival";
import type { Language } from "@whox-that/core/shared";
import type { AnswerReporter, Entry, Recorder, ReportReason } from "../records";
import type { AiBudget, AiLimits, NewAi } from "./ai";
import { answerIn } from "./answers";
import type { Cards } from "./cards";
import { hasContactDetails } from "./contactDetails";
import { Draft } from "./draft";
import { finishedGame } from "./finishedGame";
import { currentState, type Game, hadAi, hasStarted, hasStopped, wakeRival } from "./game";
import type { Log } from "./log";
import { textOf } from "./match";
import { lookForWork } from "./pendingWork";
import { createRivalWork, LEASE_MS } from "./rivalWork";
import { messagesFor, summaryOf, viewOf } from "./sides";
import type { GameStore, GameWork, Plan, Work } from "./store";

/** Later than this without an action, the game is a draw. */
const RESUME_MS = RESUME_HOURS * 60 * 60_000;
/** The same before they choose a character. Anybody can create many of these games, and each one uses memory. */
const CHOOSE_MS = 30 * 60_000;
/** More time for a server to end it. If none does, Redis deletes it. */
const LATE_MS = 10 * 60_000;
/** After its end, a game stays for a rematch or a last look. */
const ENDED_MS = 60 * 60_000;
/** The same for a game that never started. It is enough for a browser that is looking at it. */
const NEVER_STARTED_MS = 60_000;

/** How many times a change starts again because another one came first. */
const MAX_TRIES = 5;

export interface GamesOptions {
  readonly store: GameStore;
  /** The simple one. */
  readonly rival: Rival;
  /** A new one for each try, so each call belongs to a game. Null if this server has no AI. */
  readonly ai: NewAi | null;
  readonly budget: AiBudget;
  readonly aiLimits: AiLimits;
  /** Takes a game out of the counters with these names. */
  readonly giveBack: (countedIn: readonly string[]) => Promise<void>;
  readonly cards: Cards;
  readonly now: () => number;
  /** Numbers in [0, 1). They choose the rival's character, so nobody may be able to guess them. */
  readonly random: () => number;
  /** Receives the games that have ended, already saved in the outbox. */
  readonly deliver: Recorder["deliver"];
  /** Encrypts them, so nothing outside a game has the reported answer in clear. */
  readonly newReport: AnswerReporter;
  readonly log: Log;
}

export interface NewGame {
  readonly language: Language;
  /** The simple one by default. */
  readonly opponent?: "ai" | "simple";
  /** For a rematch, so that the first turn alternates. */
  readonly previousGameId?: string;
  /** The names of the counters that already have this game, if it uses an AI game of the person. */
  readonly countedIn?: readonly string[];
}

/** Returns the next game, the same one if there is nothing to change, or a reply that refuses it. */
type Step = (game: Game) => Game | Reply;
/** What else goes to the outbox with the next game. */
type EntriesFor = (game: Game) => readonly Entry[];

const OK: Reply = { ok: true };
const NOT_FOUND: Reply = { ok: false, error: { code: "game_not_found" } };
const NOT_AVAILABLE: Reply = { ok: false, error: { code: "not_available" } };
const CONTACT_DETAILS: Reply = { ok: false, error: { code: "contact_details" } };
const PLAYING_AI = { type: "ai", hasStopped: false, isResting: false } as const;
const rejected = (rejection: Rejection): Reply => ({ ok: false, error: { code: "rejected", rejection } });

/** When it is a draw if the person doesn't come back. */
const endOf = (game: Game): number => game.lastActionAt + (hasStarted(game) ? RESUME_MS : CHOOSE_MS);

/** What is kept of a game against the simple rival or the AI, if it has just ended. */
const finishedIn = (before: Game, after: Game, at: number) =>
  finishedGame(before, after, {
    rival: hadAi(after) ? "ai" : "simple",
    language: after.language,
    endedAt: at,
    people: { player: after.personId },
    ...(after.ai && { ai: { ...after.ai, simpleTookOver: after.rival.type === "simple" } }),
  });

/** Runs the games of all the people. Who asks has already been recognized. */
export function createGames(options: GamesOptions) {
  const { store, rival, ai, budget, aiLimits, giveBack, cards, now, random, deliver, newReport, log } = options;
  const rivalWork = createRivalWork({ rival, ai, budget, aiLimits, store, now, log, change });
  const stopping = new AbortController();
  let looking = Promise.resolve();

  /** `previous` is null for a new game. */
  function planFor(game: Game, previous: Game | null): Plan<GameWork> {
    const end = game.state.phase === "ended" ? null : endOf(game);
    const deleteAt = end === null ? now() + (hasStarted(game) ? ENDED_MS : NEVER_STARTED_MS) : end + LATE_MS;
    // While the rival thinks, its work may belong to another server.
    if (game.rivalSince === (previous?.rivalSince ?? null)) return { deleteAt, work: { end } };
    // This server starts it now.
    return { deleteAt, work: { end, rival: game.rivalSince === null ? null : now() + LEASE_MS } };
  }

  /** Never fails, because the game goes on without it. */
  async function stopCounting(countedIn: readonly string[]): Promise<void> {
    if (countedIn.length === 0) return;
    await giveBack(countedIn).catch((err: unknown) => log.error({ err }, "An AI game wasn't given back"));
  }

  /**
   * Applies a step to the newest version of a game and saves it. It can try several times, because another
   * change may come first.
   */
  async function change(id: string, step: Step, entriesFor: EntriesFor = () => []): Promise<Reply> {
    for (let tries = 0; tries < MAX_TRIES; tries++) {
      const game = await store.load(id);
      if (!game) return NOT_FOUND;
      const result = step(game);
      if ("ok" in result) return result;
      if (result === game) return OK;
      const next = { ...result, version: game.version + 1 };
      const entries = [...finishedIn(game, next, now()), ...entriesFor(next)];
      if (!(await store.save(next, { ...planFor(next, game), entries }))) continue;
      deliver(entries);
      // Only once, because nobody else can save this version.
      if (next.countedIn.length === 0) await stopCounting(game.countedIn);
      if (next.rivalSince !== game.rivalSince) await rivalWork.start(next);
      return OK;
    }
    throw new Error("Other changes always came first");
  }

  const changeOwn = (personId: string, id: string, step: Step, entriesFor?: EntriesFor) =>
    change(id, (game) => (game.personId === personId ? step(game) : NOT_FOUND), entriesFor);

  function endBy(type: "abandon" | "giveUp", game: Game): Game | Reply {
    if (game.state.phase === "ended") return rejected({ code: "game_ended" });
    const ended = new Draft(game, now()).do("player", { type }).result;
    // Without answers to check, the rival has nothing to do.
    return hasStarted(ended) ? wakeRival(ended, now()) : { ...ended, mismatches: [] };
  }
  /** A draw: the person started something else, or didn't come back in time. */
  const abandon = (game: Game) => endBy("abandon", game);
  /** A loss. */
  const giveUp = (game: Game) => endBy("giveUp", game);

  async function loadOwn(personId: string, id: string | null | undefined): Promise<Game | null> {
    const game = id ? await store.load(id) : null;
    return game?.personId === personId ? game : null;
  }

  /** A game where the rival has already chosen. */
  async function deal(personId: string, newGame: NewGame, previous: Game | null): Promise<Game> {
    const { language, opponent, countedIn = [] } = newGame;
    const characters = await cards.draw();
    const cast = { characters: characters.map(({ id }) => id), names: namesFor(characters) };
    const state =
      previous?.state.phase === "ended"
        ? createRematch(previous.state, random, cast)
        : createGame({ ...cast, mode: "ai", aiSide: "rival" }, random);
    const game: Game = {
      id: randomUUID(),
      version: 1,
      personId,
      language,
      rival: opponent === "ai" ? PLAYING_AI : { type: "simple" },
      ai: null,
      countedIn,
      characters,
      state,
      pending: null,
      messages: [],
      lastActionAt: now(),
      rivalSince: null,
      mismatches: null,
    };
    const character = cast.characters[Math.floor(random() * CHARACTER_COUNT)] ?? "";
    return new Draft(game, now()).do("rival", { type: "choose", character }).result;
  }

  function messageOf(game: Game): GameMessage {
    const view = viewOf(currentState(game, now()), "player");
    return {
      id: game.id,
      version: game.version,
      sentAt: now(),
      language: game.language,
      characters: cards.withPictures(game.characters),
      view,
      messages: messagesFor(game, "player"),
      rival: game.rival,
      // Nobody waits for its check after the end.
      rivalTyping: game.rivalSince !== null && view.phase !== "ended",
      hasAiAnswers: hadAi(game),
      summary: summaryOf(game.state, "player", game.mismatches ?? []),
    };
  }

  async function doWork({ type, id }: Work<GameWork>): Promise<void> {
    if (type === "end") {
      await change(id, (game) => (now() >= endOf(game) ? abandon(game) : game));
    } else {
      const game = await store.load(id);
      if (game) await rivalWork.start(game);
    }
  }

  return {
    /** Looks for pending work until `stop`, also of servers that have stopped. */
    run() {
      looking = lookForWork({ store, doWork, leaseMs: LEASE_MS, now, log, signal: stopping.signal });
    },

    /** Takes no more work, and leaves the unfinished one for another server. */
    async stop(): Promise<void> {
      stopping.abort();
      await Promise.all([looking, rivalWork.stop()]);
    },

    /** Why a new game can't have the AI now. The ones that have already started can go on for longer. */
    async whyNoAi(): Promise<"not_available" | "ai_budget_spent" | null> {
      if (!ai) return "not_available";
      return (await budget.spent()) < aiLimits.newGames ? null : "ai_budget_spent";
    },

    /**
     * Starts a game and returns its id. The unfinished one of this person ends as a draw. If it fails, the
     * new one no longer counts anywhere.
     */
    async start(personId: string, newGame: NewGame): Promise<string> {
      try {
        for (let tries = 0; tries < MAX_TRIES; tries++) {
          const place = await store.placeOf(personId);
          if (place?.type === "game") await change(place.id, abandon);
          const game = await deal(personId, newGame, await loadOwn(personId, newGame.previousGameId));
          if (await store.create(game, place, planFor(game, null))) return game.id;
        }
        throw new Error("Other games of this person always came first");
      } catch (error) {
        await stopCounting(newGame.countedIn ?? []);
        throw error;
      }
    },

    async unfinishedGameOf(personId: string): Promise<string | null> {
      const place = await store.placeOf(personId);
      const game = place?.type === "game" ? await loadOwn(personId, place.id) : null;
      return game && game.state.phase !== "ended" ? game.id : null;
    },

    /**
     * Gives the unfinished game of a guest to their account, if the account `isFree`: without a game or a room
     * of its own. If not, everything stays as it was.
     */
    async handOver(from: string, to: string, isFree: () => Promise<boolean>): Promise<void> {
      for (let tries = 0; tries < MAX_TRIES; tries++) {
        const place = await store.placeOf(from);
        const game = place?.type === "game" ? await loadOwn(from, place.id) : null;
        if (!game || game.state.phase === "ended") return;
        // Before asking if they are free, so if they enter another place meanwhile, the store refuses this.
        const previous = await store.placeOf(to);
        if (!(await isFree())) return;
        const next: Game = { ...game, version: game.version + 1, personId: to };
        if (await store.handOver(next, planFor(next, game), { from, to, previous })) return;
      }
      throw new Error("Other changes always came first");
    },

    /** Everything that this person may see. Null if they have no such game. */
    async messageFor(personId: string, id: string): Promise<GameMessage | null> {
      const game = await loadOwn(personId, id);
      return game && messageOf(game);
    },

    /** Says whether this person can watch the game. If its rival had failed, it tries again. */
    watch: (personId: string, id: string) => changeOwn(personId, id, (game) => wakeRival(game, now())),

    act: (personId: string, id: string, action: PlayerAction) =>
      changeOwn(personId, id, (game) => {
        // First of all, because OpenAI would receive it.
        if (game.rival.type === "ai" && hasContactDetails(textOf(action) ?? "")) return CONTACT_DETAILS;
        const attempt = applyPlayerAction(currentState(game, now()), "player", action, { now: now() });
        if (!attempt.ok) return rejected(attempt.rejection);
        return wakeRival(new Draft(game, now()).act(action, attempt.state.phase === "ended").result, now());
      }),

    /** Gives up. */
    leave: (personId: string, id: string) => changeOwn(personId, id, giveUp),

    /** The person has entered another place. */
    abandon: (personId: string, id: string) => changeOwn(personId, id, abandon),

    /** When the AI has stopped: asks it again, or goes on with the simple rival, its character and its cards. */
    chooseRival: (personId: string, id: string, choice: "simple" | "tryAgain") =>
      changeOwn(personId, id, (game) => {
        if (!hasStopped(game) || game.state.phase === "ended") return NOT_AVAILABLE;
        const next: Game = { ...game, rival: PLAYING_AI, lastActionAt: now() };
        if (choice === "tryAgain") return wakeRival(next, now());
        // The turns of the AI without lowering a card aren't its own, or the game could end as a draw at once.
        const state = { ...game.state, aiIdleTurns: 0 };
        return wakeRival({ ...next, rival: { type: "simple" }, state }, now());
      }),

    /** Reports one answer of a game with the AI, also after the end. The game stays as it was. */
    report: (personId: string, id: string, messageId: string, reason: ReportReason | null) =>
      changeOwn(
        personId,
        id,
        // The copy makes it save the game, and the report goes with it.
        (game) => (hadAi(game) && answerIn(game, messageId) ? { ...game } : NOT_AVAILABLE),
        (game) => {
          const answered = answerIn(game, messageId);
          const character = game.characters.find((card) => card.id === game.state.sides.rival.secret)?.name ?? "";
          return answered
            ? [newReport({ gameId: id, messageId, reason, language: game.language, character, ...answered, at: now() })]
            : [];
        },
      ),
  };
}

export type Games = ReturnType<typeof createGames>;
