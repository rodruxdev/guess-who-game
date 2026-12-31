import { applyAction, type GameState, type PlayerAction, viewFor } from "@whox-that/core/game";
import type { Language } from "@whox-that/core/shared";
import type { Match } from "./match";

/** Change it whenever `Game` or the state of the rules changes. A server only reads the games with its number. */
export const GAME_FORMAT = 2;

/** One person against the rival. `messageFor` builds what the person may see. */
export interface Game extends Match {
  /** Grows by one with each save. */
  readonly version: number;
  readonly personId: string;
  readonly language: Language;
  /** Its message is in the chat but not in the state: only the rival can tell whether it is valid. */
  readonly pending: Pending | null;
  /** Of the person. */
  readonly lastActionAt: number;
  /**
   * The version in which the rival started to think, so an answer that comes late is recognized.
   * Null when the rival has nothing to do, or when it has failed.
   */
  readonly rivalSince: number | null;
  /** The person's answers that didn't match. Null until the rival checks them, after the end. */
  readonly mismatches: readonly number[] | null;
}

/** A message of the person that waits for the rival's reaction. */
export type Pending = Extract<PlayerAction, { type: "ask" | "answer" | "requestBetter" }>;

/** The game as if the pending message were already accepted. */
export function currentState({ state, pending }: Game, now: number): GameState {
  if (!pending) return state;
  const result = applyAction(state, "player", pending, { now });
  if (!result.ok) throw new Error("The pending message no longer fits the game");
  return result.state;
}

/** Starts the rival's turn, or its final check, if the game waits for it and nobody has started it. */
export function wakeRival(game: Game, now: number): Game {
  const { phase, toAct } = viewFor(currentState(game, now), "rival");
  const isNeeded = phase === "ended" ? game.mismatches === null : toAct === "rival";
  return isNeeded && game.rivalSince === null ? { ...game, rivalSince: game.version + 1 } : game;
}
