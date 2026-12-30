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
import type { Recorder } from "../records";
import type { Cards } from "./cards";
import { Draft } from "./draft";
import { finishedGame } from "./finishedGame";
import { currentState, type Game, wakeRival } from "./game";
import type { Log } from "./log";
import { lookForWork } from "./pendingWork";
import { createRivalWork, LEASE_MS } from "./rivalWork";
import { messagesFor, summaryOf, viewOf } from "./sides";
import type { GameStore, GameWork, Plan, Work } from "./store";

/** Later than this without an action, the person loses. */
const RESUME_MS = RESUME_HOURS * 60 * 60_000;
/** More time for a server to end it. If none does, Redis deletes it. */
const LATE_MS = 10 * 60_000;
/** After its end, a game stays for a rematch or a last look. */
const ENDED_MS = 60 * 60_000;

/** How many times a change starts again because another one came first. */
const MAX_TRIES = 5;

export interface GamesOptions {
  readonly store: GameStore;
  readonly rival: Rival;
  readonly cards: Cards;
  readonly now: () => number;
  /** Numbers in [0, 1). They choose the rival's character, so nobody may be able to guess them. */
  readonly random: () => number;
  /** Receives the games that have ended, already saved in the outbox. */
  readonly deliver: Recorder["deliver"];
  readonly log: Log;
}

export interface NewGame {
  readonly language: Language;
  /** For a rematch, so that the first turn alternates. */
  readonly previousGameId?: string;
}

const OK: Reply = { ok: true };
const NOT_FOUND: Reply = { ok: false, error: { code: "game_not_found" } };
const rejected = (rejection: Rejection): Reply => ({ ok: false, error: { code: "rejected", rejection } });

/** Runs the games of all the people. Who asks has already been recognized. */
export function createGames({ store, rival, cards, now, random, deliver, log }: GamesOptions) {
  const rivalWork = createRivalWork({ rival, store, now, log, change });
  const stopping = new AbortController();
  let looking = Promise.resolve();

  /** `previous` is null for a new game. */
  function planFor(game: Game, previous: Game | null): Plan<GameWork> {
    const hasEnded = game.state.phase === "ended";
    const endsAt = game.lastActionAt + RESUME_MS;
    const end = hasEnded ? null : endsAt;
    const deleteAt = hasEnded ? now() + ENDED_MS : endsAt + LATE_MS;
    // While the rival thinks, its work may belong to another server.
    if (game.rivalSince === (previous?.rivalSince ?? null)) return { deleteAt, work: { end } };
    // This server starts it now.
    return { deleteAt, work: { end, rival: game.rivalSince === null ? null : now() + LEASE_MS } };
  }

  /**
   * Applies a step to the newest version of a game and saves it. The step returns the next game, the
   * same one if there is nothing to change, or a reply that refuses it. It can run several times.
   */
  async function change(id: string, step: (game: Game) => Game | Reply): Promise<Reply> {
    for (let tries = 0; tries < MAX_TRIES; tries++) {
      const game = await store.load(id);
      if (!game) return NOT_FOUND;
      const result = step(game);
      if ("ok" in result) return result;
      if (result === game) return OK;
      const next = { ...result, version: game.version + 1 };
      const entries = finishedGame(game, next, { rival: "simple", language: game.language, endedAt: now() });
      if (!(await store.save(next, { ...planFor(next, game), entries }))) continue;
      deliver(entries);
      if (next.rivalSince !== game.rivalSince) await rivalWork.start(next);
      return OK;
    }
    throw new Error("Other changes always came first");
  }

  const changeOwn = (personId: string, id: string, step: (game: Game) => Game | Reply) =>
    change(id, (game) => (game.personId === personId ? step(game) : NOT_FOUND));

  /** The person left the game, or didn't come back in time. */
  function abandon(game: Game): Game | Reply {
    if (game.state.phase === "ended") return rejected({ code: "game_ended" });
    return wakeRival(new Draft(game, now()).do("player", { type: "abandon" }).result, now());
  }

  async function loadOwn(personId: string, id: string | null | undefined): Promise<Game | null> {
    const game = id ? await store.load(id) : null;
    return game?.personId === personId ? game : null;
  }

  /** A game where the rival has already chosen. */
  async function deal(personId: string, language: Language, previous: Game | null): Promise<Game> {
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
      rival: { type: "simple" },
      // Nobody waits for its check after the end.
      rivalTyping: game.rivalSince !== null && view.phase !== "ended",
      summary: summaryOf(game.state, "player", game.mismatches ?? []),
    };
  }

  async function doWork({ type, id }: Work<GameWork>): Promise<void> {
    if (type === "end") {
      const isOver = (game: Game) => now() >= game.lastActionAt + RESUME_MS;
      await change(id, (game) => (isOver(game) ? abandon(game) : game));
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

    /** Starts a game and returns its id. The unfinished one of this person ends as a loss. */
    async start(personId: string, { language, previousGameId }: NewGame): Promise<string> {
      for (let tries = 0; tries < MAX_TRIES; tries++) {
        const place = await store.placeOf(personId);
        if (place?.type === "game") await change(place.id, abandon);
        const game = await deal(personId, language, await loadOwn(personId, previousGameId));
        if (await store.create(game, place, planFor(game, null))) return game.id;
      }
      throw new Error("Other games of this person always came first");
    },

    async unfinishedGameOf(personId: string): Promise<string | null> {
      const place = await store.placeOf(personId);
      const game = place?.type === "game" ? await loadOwn(personId, place.id) : null;
      return game && game.state.phase !== "ended" ? game.id : null;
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
        const attempt = applyPlayerAction(currentState(game, now()), "player", action, { now: now() });
        if (!attempt.ok) return rejected(attempt.rejection);
        return wakeRival(new Draft(game, now()).act(action, attempt.state.phase === "ended").result, now());
      }),

    leave: (personId: string, id: string) => changeOwn(personId, id, abandon),
  };
}

export type Games = ReturnType<typeof createGames>;
