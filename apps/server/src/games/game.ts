import type { Character } from "@whox-that/core/characters";
import { applyAction, type GameState, type PlayerAction, viewFor } from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";
import type { Language } from "@whox-that/core/shared";

/** Change it whenever `Game` or the state of the rules changes. Saved games with another number end. */
export const GAME_FORMAT = 1;

/** Has both characters. Nobody receives it: `messageFor` builds what its person may see. */
export interface Game {
  readonly id: string;
  /** Grows by one with each save. */
  readonly version: number;
  readonly personId: string;
  readonly language: Language;
  readonly characters: readonly Character[];
  /** Without the pending message: only the rival can tell whether it is valid. */
  readonly state: GameState;
  readonly pending: Pending | null;
  readonly messages: readonly ChatMessage[];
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
