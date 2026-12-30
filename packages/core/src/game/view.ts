import {
  canGuess,
  canSurrender,
  claimWinAt,
  clarificationsLeft,
  otherSide,
  requestsLeft,
  sideToAct,
  upCount,
} from "./rules";
import type { GameState, GameSummary, GameView, Side } from "./types";

/**
 * The only thing a UI or a rival may receive. Fields are listed one by one, so
 * a new private field in the state stays private.
 */
export function viewFor(state: GameState, side: Side): GameView {
  const own = state.sides[side];
  const other = state.sides[otherSide(side)];
  return {
    side,
    mode: state.mode,
    callMode: state.callMode,
    phase: state.phase,
    firstTurn: state.firstTurn,
    turn: state.turn,
    turnNumber: state.turnNumber,
    toAct: sideToAct(state),
    canGuess: canGuess(state, side),
    requestsLeft: requestsLeft(state),
    clarificationsLeft: clarificationsLeft(state),
    own: {
      secret: own.secret,
      cards: own.positions.map((character, i) => ({ character, down: own.down[i] === true })),
      upCount: upCount(own),
      unknownCount: own.unknownCount,
      missedTurns: own.missedTurns,
      canSurrender: canSurrender(state, side),
    },
    other: {
      hasChosen: other.secret !== null,
      secret: state.phase === "ended" ? other.secret : null,
      down: [...other.down],
      upCount: upCount(other),
      unknownCount: other.unknownCount,
      missedTurns: other.missedTurns,
      connected: other.disconnectedAt === null,
    },
    history: structuredClone(state.history),
    messageCount: state.messageCount,
    messageLimit: state.messageLimit,
    invalidCount: state.invalidCount,
    deadline: state.deadline,
    claimWinAt: claimWinAt(state, side),
    result: state.result && { ...state.result },
  };
}

/**
 * What both sides see at the end; null before it. The caller decides which
 * answers didn't match the character and passes the ids of those questions.
 */
export function summarize(
  state: GameState,
  notMatching: readonly number[] = [],
): GameSummary | null {
  if (!state.result) return null;
  return {
    result: { ...state.result },
    secrets: { player: state.sides.player.secret, rival: state.sides.rival.secret },
    history: structuredClone(state.history).map((entry) =>
      entry.type === "question"
        ? { ...entry, markedAsNotMatching: notMatching.includes(entry.id) }
        : entry,
    ),
  };
}
