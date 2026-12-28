import { type Character, type CharacterSetAdapter, drawCharacters, namesFor } from "../characters";
import {
  applyPlayerAction,
  CHARACTER_COUNT,
  createGame,
  createRematch,
  type GameState,
  type PlayerAction,
  RESUME_HOURS,
  summarize,
  viewFor,
} from "../game";
import { askRival, type Rival, type RivalResult } from "../rival";
import type { Language } from "../shared";
import { currentState, Draft, type SessionGame } from "./draft";
import { createSaves, type SaveStorage } from "./savedGame";
import type { ActResult, ErrorReport, SessionError, SessionSnapshot } from "./types";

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

interface Deck {
  characters: readonly Character[];
  /** Settles when no more pictures will arrive. */
  pictures: Promise<void>;
}

/** Works with React as `useSyncExternalStore(session.subscribe, session.getSnapshot)`. */
export interface GameSession {
  subscribe(this: void, listener: () => void): () => void;
  getSnapshot(this: void): SessionSnapshot;
  /** Draws the cards of the next game and loads their pictures, now and after each game. */
  prepare(this: void): void;
  /** Starts a game with the drawn cards, replacing any unfinished one. */
  start(this: void): Promise<void>;
  /** Goes back to the unfinished game. False if there is none that can be used. */
  resume(this: void): boolean;
  act(this: void, action: PlayerAction): ActResult;
  /** Repeats what failed. Does nothing without an error. */
  retry(this: void): void;
  /** New cards, and the other side starts. Only after the end. */
  rematch(this: void): Promise<void>;
  /** Stops the rival and closes the game. An unfinished one can be resumed for 24 hours. */
  leave(this: void): void;
  setLanguage(this: void, language: Language): void;
}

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
  const listeners = new Set<() => void>();
  let language = options.language;
  let game: SessionGame | null = null;
  let status: SessionSnapshot["status"] = "idle";
  let error: SessionError | null = null;
  let mismatches: readonly number[] = [];
  /** The rival's work in progress. Replacing it makes older results void. */
  let thinking: AbortController | null = null;
  /** Changes with every game, so late loads and pictures of another one are ignored. */
  let gameToken = {};
  let load: () => Promise<void> = () => Promise.resolve();
  /** The cards of the next game. They keep getting pictures after the game takes them. */
  let deck: Deck | null = null;
  let drawing: Promise<Deck | null> | null = null;
  let drawsAhead = false;
  let snapshot = createSnapshot();

  function createSnapshot(): SessionSnapshot {
    return {
      status,
      language,
      characters: game?.characters ?? deck?.characters ?? [],
      view: game && viewFor(currentState(game, now()), "player"),
      messages: game?.messages ?? [],
      // The final check of the answers also uses the rival, but nobody waits for it.
      rivalTyping: thinking !== null && status === "playing",
      error,
      summary: game && summarize(game.state, mismatches),
      canResume: status === "idle" && saves.read() !== null,
    };
  }

  /** A function, because awaiting lets the status change behind the compiler's back. */
  const hasEnded = (): boolean => status === "ended";

  function publish(): void {
    snapshot = createSnapshot();
    listeners.forEach((listener) => listener());
  }

  function stopRival(): void {
    thinking?.abort();
    thinking = null;
  }

  /** Stores the new state of the game; the caller publishes it. */
  function commit(next: SessionGame): void {
    game = next;
    const { state, ...rest } = next;
    if (state.phase === "ended") {
      status = "ended";
      saves.clear();
      drawAhead();
      return;
    }
    saves.write({ ...rest, game: state, savedAt: now() });
  }

  function context(state: GameState, characters: readonly Character[], signal: AbortSignal) {
    return { view: viewFor(state, "rival"), characters, language, signal };
  }

  /** Lets the rival act until the game waits for the player, fails or ends. */
  async function runRival(): Promise<void> {
    while (game && status === "playing" && !thinking && !error) {
      const state = currentState(game, now());
      const view = viewFor(state, "rival");
      if (view.toAct !== "rival") return;
      const work = new AbortController();
      thinking = work;
      publish();
      const request = context(state, game.characters, work.signal);
      const outcome =
        view.phase === "answering"
          ? { job: "answer" as const, result: await askRival(rival, "answer", request, rivalTimeLimitMs) }
          : { job: "playTurn" as const, result: await askRival(rival, "playTurn", request, rivalTimeLimitMs) };
      // The game was left, ended or replaced meanwhile.
      if (thinking !== work) return;
      thinking = null;
      error = { code: "rival_unavailable", canRetry: true };
      reportRival(outcome.result);
      try {
        const draft = new Draft(game, now());
        if (outcome.job === "answer" && outcome.result.ok) {
          commit(draft.applyReply(outcome.result.value).result);
          error = null;
        } else if (outcome.job === "playTurn" && outcome.result.ok) {
          commit(draft.applyMove(outcome.result.value).result);
          error = null;
        }
      } catch {
        // Such as naming its own character. The reason stays private.
        report("rival_broke_rule");
      }
      if (hasEnded()) void checkAnswers();
      // Only published here when the loop stops: the next round publishes itself.
      if (error || hasEnded() || !isRivalsTurn()) publish();
    }
  }

  function reportRival(result: RivalResult<unknown>): void {
    if (!result.ok && result.reason === "rival_unavailable") report(result.cause);
  }

  const isRivalsTurn = (): boolean =>
    game !== null && viewFor(currentState(game, now()), "rival").toAct === "rival";

  /** Looks for the player's answers that didn't match. Without it, none is marked. */
  async function checkAnswers(): Promise<void> {
    if (!game) return;
    const token = gameToken;
    const work = new AbortController();
    thinking = work;
    const result = await askRival(
      rival,
      "findMismatches",
      context(game.state, game.characters, work.signal),
      rivalTimeLimitMs,
    );
    if (thinking === work) thinking = null;
    reportRival(result);
    if (!result.ok || token !== gameToken) return;
    mismatches = result.value;
    publish();
  }

  /** Draws the next cards once, however many times it is called. Null if they didn't load. */
  function drawDeck(): Promise<Deck | null> {
    drawing ??= (async () => {
      try {
        const { characters: pool } = await adapter.loadSet();
        const drawn: Deck = {
          characters: drawCharacters(pool, CHARACTER_COUNT, random),
          pictures: Promise.resolve(),
        };
        deck = drawn;
        drawn.pictures = adapter.resolvePictures(drawn.characters).then(
          (resolved) => {
            if (resolved.failures.length > 0) report("pictures_not_loaded");
            drawn.characters = resolved.characters;
            if (!game && deck === drawn) publish();
          },
          // Cards without a picture show the character's name.
          () => report("pictures_not_loaded"),
        );
        return drawn;
      } catch {
        drawing = null;
        report("cards_not_loaded");
        return null;
      }
    })();
    return drawing;
  }

  /** So the board always has someone on it. A failure shows up when a game starts. */
  function drawAhead(): void {
    if (!drawsAhead) return;
    void drawDeck().then((drawn) => {
      if (drawn && !game) publish();
    });
  }

  async function addPictures(token: object, characters: readonly Character[]): Promise<void> {
    // A resumed game already has most of them, and the source is a free service.
    const missing = characters.filter(({ pictureUrl }) => pictureUrl === null);
    if (missing.length === 0) return;
    try {
      const resolved = await adapter.resolvePictures(missing);
      if (resolved.failures.length > 0) report("pictures_not_loaded");
      showPictures(token, resolved.characters);
    } catch {
      // Cards without a picture show the character's name.
      report("pictures_not_loaded");
    }
  }

  function showPictures(token: object, characters: readonly Character[]): void {
    if (token !== gameToken || !game) return;
    const pictures = new Map(characters.map((card) => [card.id, card.pictureUrl]));
    const next = game.characters.map((card) => ({
      ...card,
      pictureUrl: pictures.get(card.id) ?? card.pictureUrl,
    }));
    if (status === "playing") commit({ ...game, characters: next });
    else game = { ...game, characters: next };
    publish();
  }

  function begin(previous: GameState | null): Promise<void> {
    stopRival();
    const token = {};
    gameToken = token;
    const messageNumber = game?.messageNumber ?? 0;
    game = null;
    mismatches = [];
    load = async () => {
      status = "loading";
      error = null;
      publish();
      const drawn = await drawDeck();
      if (token !== gameToken) return;
      const fail = () => {
        error = { code: "load_failed", canRetry: true };
        publish();
      };
      if (!drawn) return fail();
      try {
        const { characters } = drawn;
        const cast = { characters: characters.map(({ id }) => id), names: namesFor(characters) };
        const state = previous
          ? createRematch(previous, random, cast)
          : createGame({ ...cast, mode: "ai", aiSide: "rival" }, random);
        const fresh = { characters, state, pending: null, messages: [], messageNumber };
        const character = cast.characters[Math.floor(random() * CHARACTER_COUNT)] ?? "";
        const { result } = new Draft(fresh, now()).do("rival", { type: "choose", character });
        status = "playing";
        commit(result);
        deck = null;
        drawing = null;
        publish();
        if (characters.some(({ pictureUrl }) => pictureUrl === null)) {
          void drawn.pictures.then(() => showPictures(token, drawn.characters));
        }
      } catch {
        // They loaded, but a game can't be made with them.
        report("cards_not_loaded");
        fail();
      }
    };
    return load();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getSnapshot: () => snapshot,

    prepare() {
      drawsAhead = true;
      drawAhead();
    },

    start: () => begin(null),

    resume() {
      if (status !== "idle") return false;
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
      gameToken = {};
      mismatches = [];
      error = null;
      status = "playing";
      if (now() - savedAt > RESUME_WITHIN_MS) {
        const draft = new Draft(restored, now()).hold(null);
        commit(draft.do("player", { type: "abandon" }).result);
        publish();
        void checkAnswers();
      } else {
        game = restored;
        publish();
        void runRival();
      }
      void addPictures(gameToken, restored.characters);
      return true;
    },

    act(action) {
      if (!game || status !== "playing") {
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
        stopRival();
        error = null;
        commit(draft.hold(null).result);
        publish();
        void checkAnswers();
        return { ok: true };
      }
      commit(draft.result);
      publish();
      void runRival();
      return { ok: true };
    },

    retry() {
      if (!error) return;
      if (error.code === "load_failed") {
        void load();
        return;
      }
      error = null;
      void runRival();
    },

    rematch() {
      if (!game || status !== "ended") {
        return Promise.reject(new Error("The previous game is still being played"));
      }
      return begin(game.state);
    },

    leave() {
      stopRival();
      gameToken = {};
      game = null;
      status = "idle";
      error = null;
      mismatches = [];
      publish();
      drawAhead();
    },

    setLanguage(next) {
      if (next === language) return;
      language = next;
      publish();
    },
  };
}
