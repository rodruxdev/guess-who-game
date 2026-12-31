import { randomUUID } from "node:crypto";
import { type CharacterSetAdapter, namesFor } from "@whox-that/core/characters";
import {
  applyPlayerAction,
  CHARACTER_COUNT,
  createGame,
  createRematch,
  type PlayerAction,
  type Rejection,
  RESUME_HOURS,
  summarize,
  viewFor,
} from "@whox-that/core/game";
import type { GameMessage, Reply } from "@whox-that/core/protocol";
import type { Rival } from "@whox-that/core/rival";
import type { Language } from "@whox-that/core/shared";
import { createCards } from "./cards";
import { Draft } from "./draft";
import { currentState, type Game, wakeRival } from "./game";
import type { Log } from "./log";
import { createRivalWork, LEASE_MS } from "./rivalWork";
import type { GameStore, Plan, Work } from "./store";
import { wait } from "./wait";

/** Later than this without an action, the person loses. */
const RESUME_MS = RESUME_HOURS * 60 * 60_000;
/** Then the game stays a little more, so that a person who is still there sees the end. */
const LAST_LOOK_MS = 10 * 60_000;

/** How often a server looks at the list of pending work. */
const LOOK_MS = 1_000;

/** How many times a change starts again because another one came first. */
const MAX_TRIES = 5;

export interface GamesOptions {
  readonly store: GameStore;
  readonly rival: Rival;
  readonly adapter: CharacterSetAdapter;
  readonly now: () => number;
  /** Numbers in [0, 1). They choose the rival's character, so nobody may be able to guess them. */
  readonly random: () => number;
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
export function createGames({ store, rival, adapter, now, random, log }: GamesOptions) {
  const cards = createCards({ adapter, now, random, log });
  const rivalWork = createRivalWork({ rival, store, now, log, change });
  const stopping = new AbortController();
  let looking = Promise.resolve();

  /** `previous` is null for a new game. */
  function planFor(game: Game, previous: Game | null): Plan {
    const endsAt = game.lastActionAt + RESUME_MS;
    const end = game.state.phase === "ended" ? null : endsAt;
    const deleteAt = endsAt + LAST_LOOK_MS;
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
      if (!(await store.save(next, planFor(next, game)))) continue;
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
    const view = viewFor(currentState(game, now()), "player");
    return {
      id: game.id,
      version: game.version,
      sentAt: now(),
      language: game.language,
      characters: cards.withPictures(game.characters),
      view,
      messages: game.messages,
      rival: { type: "simple" },
      // Nobody waits for its check after the end.
      rivalTyping: game.rivalSince !== null && view.phase !== "ended",
      summary: summarize(game.state, game.mismatches ?? []),
    };
  }

  async function doWork({ type, gameId }: Work): Promise<void> {
    if (type === "end") {
      const isOver = (game: Game) => now() >= game.lastActionAt + RESUME_MS;
      await change(gameId, (game) => (isOver(game) ? abandon(game) : game));
    } else {
      const game = await store.load(gameId);
      if (game) await rivalWork.start(game);
    }
  }

  async function lookForWork(): Promise<void> {
    let hasFailed = false;
    for (;;) {
      await wait(LOOK_MS, stopping.signal);
      if (stopping.signal.aborted) return;
      try {
        const taken = await store.takeWork(now(), now() + LEASE_MS);
        await Promise.all(taken.map(doWork));
        hasFailed = false;
      } catch (err) {
        // Without the store, it fails each second.
        if (!hasFailed) log.error({ err }, "The pending work can't be done");
        hasFailed = true;
      }
    }
  }

  return {
    /** Looks for pending work until `stop`, also of servers that have stopped. */
    run() {
      looking = lookForWork();
    },

    /** Takes no more work, and leaves the unfinished one for another server. */
    async stop(): Promise<void> {
      stopping.abort();
      await Promise.all([looking, rivalWork.stop()]);
    },

    /** Starts a game and returns its id. The unfinished one of this person ends as a loss. */
    async start(personId: string, { language, previousGameId }: NewGame): Promise<string> {
      for (let tries = 0; tries < MAX_TRIES; tries++) {
        const lastId = await store.lastGameOf(personId);
        if (lastId !== null) await change(lastId, abandon);
        const game = await deal(personId, language, await loadOwn(personId, previousGameId));
        if (await store.create(game, lastId, planFor(game, null))) return game.id;
      }
      throw new Error("Other games of this person always came first");
    },

    async unfinishedGameOf(personId: string): Promise<string | null> {
      const game = await loadOwn(personId, await store.lastGameOf(personId));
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
