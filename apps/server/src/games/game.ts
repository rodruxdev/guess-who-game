import { applyAction, type GameState, type PlayerAction, viewFor } from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";
import type { Language } from "@whox-that/core/shared";
import type { AiNumbers } from "../records";
import type { Match } from "./match";

/** Change it whenever `Game` or the state of the rules changes. A server only reads the games with its number. */
export const GAME_FORMAT = 5;

/** One person against the rival. `messageFor` builds what the person may see. */
export interface Game extends Match {
  /** Grows by one with each save. */
  readonly version: number;
  readonly personId: string;
  readonly language: Language;
  /** Who plays now, as the person knows it. An AI that has stopped waits for their choice. */
  readonly rival: Exclude<GameMessage["rival"], { type: "person" }>;
  /** Null until the first call of the AI. They stay here when the simple rival takes over. */
  readonly ai: AiNumbers | null;
  /** The names of the counters where it uses an AI game of its person. Empty since it was given back. */
  readonly countedIn: readonly string[];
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

/** The rival chooses first, so it starts when the person has a character. */
export const hasStarted = ({ state }: Game): boolean => state.sides.player.secret !== null;

/** If the AI plays or has played in this game. */
export const hadAi = ({ rival, ai }: Game): boolean => rival.type === "ai" || ai !== null;

export const hasStopped = ({ rival }: Game): boolean => rival.type === "ai" && rival.hasStopped;

export interface StopReason {
  /** The AI can't play today. */
  readonly isResting?: boolean;
  /** The person probably made it fail. */
  readonly isProvoked?: boolean;
}

/**
 * The rival does nothing else for now. A game where the AI stops uses no AI game of the person, also if it goes on
 * later, unless they provoked it. After the end there is nothing to choose, so the AI isn't asked again.
 */
export function stopRival(game: Game, { isResting = false, isProvoked = false }: StopReason = {}): Game {
  const stopped: Game = { ...game, rivalSince: null };
  if (game.rival.type === "simple") return stopped;
  if (game.state.phase === "ended") return { ...stopped, mismatches: [] };
  const countedIn = isProvoked ? game.countedIn : [];
  return { ...stopped, rival: { type: "ai", hasStopped: true, isResting }, countedIn };
}

/**
 * Starts the rival's turn, or its final check, if the game waits for it and nobody has started it. An AI
 * that has stopped only starts again when the person chooses it.
 */
export function wakeRival(game: Game, now: number): Game {
  if (hasStopped(game)) return game;
  const { phase, toAct } = viewFor(currentState(game, now), "rival");
  const isNeeded = phase === "ended" ? game.mismatches === null : toAct === "rival";
  return isNeeded && game.rivalSince === null ? { ...game, rivalSince: game.version + 1 } : game;
}
