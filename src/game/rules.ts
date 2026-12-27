import type { GameState, QuestionEntry, Side, SideState } from "./types";

export const otherSide = (side: Side): Side => (side === "player" ? "rival" : "player");

export const upCount = (side: SideState): number => side.down.filter((down) => !down).length;

/** The side the game is waiting for. */
export function sideToAct({ phase, turn }: GameState): Side | null {
  if (phase === "choosing" || phase === "ended") return null;
  return phase === "answering" ? otherSide(turn) : turn;
}

/** The question being answered or reviewed, if any. */
export function openQuestion({ history }: GameState): QuestionEntry | null {
  const last = history.at(-1);
  return last?.type === "question" && last.outcome === "open" ? last : null;
}

const MAX_REQUESTS = 2;
const MAX_CLARIFICATIONS = 2;
const SURRENDER_FROM = 5;
const CLAIM_MISSED_TURNS = 2;
const CLAIM_WAIT_MS = 2 * 60_000;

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

export const canSurrender = (state: GameState, side: Side): boolean =>
  state.phase !== "ended" && state.sides[side].unknownCount >= SURRENDER_FROM;

/**
 * Earliest time a side may claim the win, or null. Only against a person: the
 * brief gives AI games their own rule for leaving.
 */
export function claimWinAt(state: GameState, side: Side): number | null {
  const other = state.sides[otherSide(side)];
  const isAway = state.sides[side].disconnectedAt !== null;
  if (state.mode === "ai" || state.phase === "ended" || isAway) return null;
  if (other.missedTurns >= CLAIM_MISSED_TURNS) return 0;
  return other.disconnectedAt === null ? null : other.disconnectedAt + CLAIM_WAIT_MS;
}

/**
 * On your turn, or once you accepted the answer if one card is left. The brief
 * doesn't say the guess must be that card, so any character is allowed.
 */
export function canGuess(state: GameState, side: Side): boolean {
  if (state.turn !== side) return false;
  if (state.phase === "asking") return true;
  return state.phase === "lowering" && upCount(state.sides[side]) === 1;
}
