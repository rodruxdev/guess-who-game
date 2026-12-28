import { type Character, type CharacterSetAdapter, namesFor } from "@whox-that/core/characters";
import {
  applyPlayerAction,
  CHARACTER_COUNT,
  createGame,
  createRematch,
  type GameState,
  RESUME_HOURS,
  summarize,
  viewFor,
} from "@whox-that/core/game";
import type { Rival } from "@whox-that/core/rival";
import type { Language } from "@whox-that/core/shared";
import { currentState, Draft, type SessionGame } from "./draft";
import { createNextCards } from "./nextCards";
import { loadPictures, withPictures } from "./pictures";
import { createPublisher } from "./publisher";
import { createRivalTurn } from "./rivalTurn";
import { createSaves, type SaveStorage } from "./savedGame";
import type { ErrorReport, GameSession, SessionError, SessionSnapshot } from "./types";

const RESUME_WITHIN_MS = RESUME_HOURS * 60 * 60 * 1_000;

export interface GameSessionOptions {
  readonly adapter: CharacterSetAdapter;
  readonly rival: Rival;
  readonly language: Language;
  /** Numbers in [0, 1). Default: Math.random. */
  readonly random?: () => number;
  /** Wall clock in milliseconds. Default: Date.now. */
  readonly now?: () => number;
  /** How long to wait for each reply of the rival. Default: 20 seconds. */
  readonly rivalTimeLimitMs?: number;
  /** Default: the browser's localStorage. */
  readonly storage?: SaveStorage;
  /** Told about every failure, also those the player doesn't notice. */
  readonly onError?: (report: ErrorReport) => void;
}

/**
 * A game against the rival in this browser. It keeps the game, its life and its save,
 * and publishes the snapshots. `nextCards` and `rivalTurn` do their part and never
 * use each other.
 */
export function createGameSession({
  adapter,
  rival,
  random = Math.random,
  now = Date.now,
  rivalTimeLimitMs,
  storage,
  onError,
  ...options
}: GameSessionOptions): GameSession {
  const report = (code: ErrorReport["code"]): void => {
    try {
      onError?.({ code });
    } catch {
      // The game matters more than the report, and there is nobody else to tell.
    }
  };
  const saves = createSaves(storage, report);
  let language = options.language;
  /** Being played or already ended. */
  let game: SessionGame | null = null;
  /** The game that is about to start, until its cards are there. */
  let loading: { readonly load: () => Promise<void>; readonly hasFailed: boolean } | null = null;
  /** Changes when the game is left or replaced. */
  let gameToken = {};

  const nextCards = createNextCards({
    adapter,
    random,
    report,
    onChange: () => {
      if (!game) publish();
    },
  });
  const rivalTurn = createRivalTurn({
    rival,
    timeLimitMs: rivalTimeLimitMs,
    now,
    report,
    table: {
      getGame: () => game,
      getLanguage: () => language,
      commit,
      publish: () => publish(),
    },
  });
  const { subscribe, getSnapshot, publish } = createPublisher(createSnapshot);

  function getStatus(): SessionSnapshot["status"] {
    if (game) return game.state.phase === "ended" ? "ended" : "playing";
    return loading ? "loading" : "idle";
  }

  function getError(): SessionError | null {
    if (loading?.hasFailed) return { code: "load_failed", canRetry: true };
    return rivalTurn.hasFailed ? { code: "rival_unavailable", canRetry: true } : null;
  }

  function createSnapshot(): SessionSnapshot {
    const status = getStatus();
    return {
      status,
      language,
      characters: game?.characters ?? nextCards.characters,
      view: game && viewFor(currentState(game, now()), "player"),
      messages: game?.messages ?? [],
      // The final check of the answers also uses the rival, but nobody waits for it.
      rivalTyping: rivalTurn.isThinking && status === "playing",
      error: getError(),
      summary: game && summarize(game.state, rivalTurn.mismatches),
      canResume: status === "idle" && saves.read() !== null,
    };
  }

  /** Stores the new state of the game; the caller publishes it. */
  function commit(next: SessionGame): void {
    game = next;
    const { state, ...rest } = next;
    if (state.phase === "ended") {
      saves.clear();
      nextCards.drawAhead();
      return;
    }
    saves.write({ ...rest, game: state, savedAt: now() });
  }

  /** Clears the table for another game. */
  function closeGame(): void {
    rivalTurn.stop();
    gameToken = {};
    game = null;
    loading = null;
  }

  /** For cards and pictures: if they arrive after `closeGame`, they are ignored. */
  function forThisGame<T>(receive: (loaded: T) => void): (loaded: T) => void {
    const token = gameToken;
    return (loaded) => {
      if (token === gameToken) receive(loaded);
    };
  }

  function showPictures(loaded: readonly Character[]): void {
    if (!game) return;
    const next = { ...game, characters: withPictures(game.characters, loaded) };
    if (getStatus() === "playing") commit(next);
    else game = next;
    publish();
  }

  function begin(previous: GameState | null): Promise<void> {
    const messageNumber = game?.messageNumber ?? 0;
    closeGame();
    const load = (): Promise<void> => {
      loading = { load, hasFailed: false };
      publish();
      return nextCards.draw().then(
        forThisGame((deck) => {
          const dealt = deck && deal(deck.characters, previous, messageNumber);
          if (!dealt) {
            loading = { load, hasFailed: true };
            publish();
            return;
          }
          loading = null;
          commit(dealt);
          nextCards.markAsTaken();
          publish();
          if (dealt.characters.some(({ pictureUrl }) => pictureUrl === null)) {
            void deck.pictures.then(forThisGame(() => showPictures(deck.characters)));
          }
        }),
      );
    };
    return load();
  }

  /** A new game where the rival has already chosen. Null if it can't be made with these cards. */
  function deal(
    characters: readonly Character[],
    previous: GameState | null,
    messageNumber: number,
  ): SessionGame | null {
    try {
      const cast = { characters: characters.map(({ id }) => id), names: namesFor(characters) };
      const state = previous
        ? createRematch(previous, random, cast)
        : createGame({ ...cast, mode: "ai", aiSide: "rival" }, random);
      const fresh = { characters, state, pending: null, messages: [], messageNumber };
      const character = cast.characters[Math.floor(random() * CHARACTER_COUNT)] ?? "";
      return new Draft(fresh, now()).do("rival", { type: "choose", character }).result;
    } catch {
      report("cards_not_loaded");
      return null;
    }
  }

  return {
    subscribe,
    getSnapshot,
    prepare: () => nextCards.prepare(),
    start: () => begin(null),

    resume() {
      if (getStatus() !== "idle") return false;
      const saved = saves.read();
      if (!saved) {
        publish();
        return false;
      }
      const { savedAt, characters, game: state, pending, messages, messageNumber } = saved;
      const restored = { characters, state, pending, messages, messageNumber };
      try {
        currentState(restored, now());
      } catch {
        report("save_not_read");
        saves.clear();
        publish();
        return false;
      }
      if (now() - savedAt > RESUME_WITHIN_MS) {
        const draft = new Draft(restored, now()).hold(null);
        commit(draft.do("player", { type: "abandon" }).result);
      } else {
        game = restored;
      }
      publish();
      rivalTurn.run();
      // The save already has most of them, and their source is a free service.
      const missing = characters.filter(({ pictureUrl }) => pictureUrl === null);
      if (missing.length > 0) void loadPictures(adapter, missing, report, forThisGame(showPictures));
      return true;
    },

    act(action) {
      if (!game || getStatus() !== "playing") {
        return { ok: false, rejection: { code: "game_ended" } };
      }
      const current = currentState(game, now());
      const attempt = applyPlayerAction(current, "player", action, { now: now() });
      if (!attempt.ok) return { ok: false, rejection: attempt.rejection };

      const draft = new Draft(game, now()).showPlayer(action);
      const isMessage =
        action.type === "ask" || action.type === "answer" || action.type === "requestBetter";
      // The rival decides first whether a message is valid, unless it used up the limit.
      if (isMessage && attempt.state.phase !== "ended") draft.hold(action);
      else draft.do("player", action);
      if (draft.result.state.phase === "ended") {
        rivalTurn.stop();
        draft.hold(null);
      }
      commit(draft.result);
      publish();
      rivalTurn.run();
      return { ok: true };
    },

    retry() {
      if (loading?.hasFailed) void loading.load();
      else rivalTurn.retry();
    },

    rematch() {
      if (!game || getStatus() !== "ended") {
        return Promise.reject(new Error("The previous game is still being played"));
      }
      return begin(game.state);
    },

    leave() {
      closeGame();
      publish();
      nextCards.drawAhead();
    },

    setLanguage(next) {
      if (next === language) return;
      language = next;
      publish();
    },
  };
}
