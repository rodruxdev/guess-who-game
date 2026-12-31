import {
  CLAIM_MISSED_TURNS,
  CLAIM_WAIT_MS,
  MAX_CLARIFICATIONS,
  MAX_REQUESTS,
  SURRENDER_FROM,
} from "./limits";
import type { GameState, QuestionEntry, ReadyEntry, Side, SideState } from "./types";

export const otherSide = (side: Side): Side => (side === "player" ? "rival" : "player");

export const upCount = (side: SideState): number => side.down.filter((down) => !down).length;

/** The side the game is waiting for. Null when nobody has the turn. */
export function sideToAct({ phase, turn }: GameState): Side | null {
  if (phase === "choosing" || phase === "calling" || phase === "ended") return null;
  return phase === "answering" ? otherSide(turn) : turn;
}

/** The question being answered or reviewed against the AI, if any. */
export function openQuestion({ history }: GameState): QuestionEntry | null {
  const last = history.at(-1);
  return last?.type === "question" && last.outcome === "open" ? last : null;
}

/** The ready-made question being answered between two people, if any. */
export function openReady({ phase, history }: GameState): ReadyEntry | null {
  const last = history.at(-1);
  return phase === "answering" && last?.type === "ready" ? last : null;
}

export function requestsLeft(state: GameState): number {
  const question = openQuestion(state);
  return question ? MAX_REQUESTS - question.requests.length : 0;
}

/** Once a question has an answer it was clear enough, so there is nothing to clarify. */
export function clarificationsLeft(state: GameState): number {
  const question = openQuestion(state);
  if (!question || question.answers.length > 0) return 0;
  return MAX_CLARIFICATIONS - state.clarifyCount;
}

export const isBeingPlayed = ({ phase }: GameState): boolean =>
  phase !== "choosing" && phase !== "ended";

/** A person can leave another one at any moment. Against the AI, it is a way out for whoever is stuck. */
export const canSurrender = (state: GameState, side: Side): boolean =>
  isBeingPlayed(state) &&
  (state.mode === "human" || state.sides[side].unknownCount >= SURRENDER_FROM);

/**
 * Earliest time a side may claim the win, or null. Before the start there is
 * nothing to win. Only against a person: the brief gives AI games their own rule
 * for leaving.
 */
export function claimWinAt(state: GameState, side: Side): number | null {
  const other = state.sides[otherSide(side)];
  const isAway = state.sides[side].disconnectedAt !== null;
  if (state.mode === "ai" || !isBeingPlayed(state) || isAway) return null;
  if (other.missedTurns >= CLAIM_MISSED_TURNS) return 0;
  return other.disconnectedAt === null ? null : other.disconnectedAt + CLAIM_WAIT_MS;
}

/**
 * On your turn, before or after your question, whatever the cards still up.
 * Not while the other side answers. In call mode, always. Any character is allowed.
 */
export const canGuess = (state: GameState, side: Side): boolean =>
  state.phase === "calling" || (state.turn === side && sideToAct(state) === side);
