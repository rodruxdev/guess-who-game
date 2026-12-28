import { type GameState, viewFor } from "@whox-that/core/game";
import { askRival, type Rival, type RivalFailure } from "@whox-that/core/rival";
import type { Language } from "@whox-that/core/shared";
import { currentState, Draft, type SessionGame } from "./draft";

/** The game the rival plays on. None of these functions makes the rival act. */
export interface Table {
  /** As it is now: the player can move cards while the rival thinks. */
  getGame(this: void): SessionGame | null;
  getLanguage(this: void): Language;
  /** Stores the next state of the game. */
  commit(this: void, next: SessionGame): void;
  /** Shows the game and what the rival is doing. */
  publish(this: void): void;
}

/** Everything the rival does in a game. */
export interface RivalTurn {
  /** It has work in progress. After the end nobody waits for it. */
  readonly isThinking: boolean;
  /** Its last reply was of no use, and the game waits for `retry`. */
  readonly hasFailed: boolean;
  /** The player's answers that didn't match. Empty until they are checked. */
  readonly mismatches: readonly number[];
  /**
   * Lets it act until the game waits for the player, fails or ends. After the end,
   * it checks the player's answers. Does nothing if it is already busy.
   */
  run(): void;
  /** Repeats what failed. */
  retry(): void;
  /** Forgets this game, because it was left, ended by the player or replaced. */
  stop(): void;
}

export interface RivalTurnOptions {
  readonly rival: Rival;
  readonly timeLimitMs: number | undefined;
  readonly now: () => number;
  readonly report: (code: RivalFailure) => void;
  readonly table: Table;
}

type Result<Job extends keyof Rival> = Awaited<ReturnType<typeof askRival<Job>>>;

export function createRivalTurn({
  rival,
  timeLimitMs,
  now,
  report,
  table,
}: RivalTurnOptions): RivalTurn {
  let thinking: AbortController | null = null;
  let hasFailed = false;
  let mismatches: readonly number[] = [];

  /** Asks for one thing. A result that comes after `stop` is dropped here, and nowhere else. */
  async function ask<Job extends keyof Rival>(
    job: Job,
    { characters }: SessionGame,
    state: GameState,
    receive: (result: Result<Job>) => void,
  ): Promise<void> {
    const work = new AbortController();
    thinking = work;
    const context = {
      view: viewFor(state, "rival"),
      characters,
      language: table.getLanguage(),
      signal: work.signal,
    };
    const result = await askRival(rival, job, context, timeLimitMs);
    if (thinking !== work) return;
    thinking = null;
    if (!result.ok && result.reason === "rival_unavailable") report(result.cause);
    receive(result);
  }

  function run(): void {
    const game = table.getGame();
    if (!game || thinking || hasFailed) return;
    const state = currentState(game, now());
    const { phase, toAct } = viewFor(state, "rival");
    if (phase === "ended") {
      void ask("findMismatches", game, state, (result) => {
        // Without the check, no answer is marked.
        if (!result.ok) return;
        mismatches = result.value;
        table.publish();
      });
      return;
    }
    if (toAct !== "rival") return;
    if (phase === "answering") {
      void ask("answer", game, state, (result) =>
        finish(result.ok && play((draft) => draft.applyReply(result.value))),
      );
    } else {
      void ask("playTurn", game, state, (result) =>
        finish(result.ok && play((draft) => draft.applyMove(result.value))),
      );
    }
    table.publish();
  }

  /** False if the rules reject it, and then the game stays as it was. */
  function play(step: (draft: Draft) => Draft): boolean {
    const game = table.getGame();
    if (!game) return false;
    try {
      table.commit(step(new Draft(game, now())).result);
      return true;
    } catch {
      // Such as naming its own character. The reason stays private.
      report("rival_broke_rule");
      return false;
    }
  }

  function finish(hasPlayed: boolean): void {
    hasFailed = !hasPlayed;
    const game = table.getGame();
    const goesOn = game && viewFor(currentState(game, now()), "rival").toAct === "rival";
    // If the rival goes on, `run` publishes.
    if (hasFailed || !goesOn) table.publish();
    run();
  }

  return {
    get isThinking() {
      return thinking !== null;
    },
    get hasFailed() {
      return hasFailed;
    },
    get mismatches() {
      return mismatches;
    },
    run,
    retry() {
      if (!hasFailed) return;
      hasFailed = false;
      run();
    },
    stop() {
      thinking?.abort();
      thinking = null;
      hasFailed = false;
      mismatches = [];
    },
  };
}
