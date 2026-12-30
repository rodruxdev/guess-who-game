import { otherSide } from "./rules";
import type { GameResult, GameSummary, GameView, HistoryEntry } from "./types";

/**
 * In the state, one of two people is the "rival". But on every screen, "player" is the person who
 * looks at it. So the second person receives their own view, and the summary, turned around.
 */

export function turnViewAround(view: GameView): GameView {
  return {
    ...view,
    side: otherSide(view.side),
    firstTurn: otherSide(view.firstTurn),
    turn: otherSide(view.turn),
    toAct: view.toAct && otherSide(view.toAct),
    history: view.history.map(turnEntry),
    result: view.result && turnResult(view.result),
  };
}

export function turnSummaryAround({ result, secrets, history }: GameSummary): GameSummary {
  return {
    result: turnResult(result),
    secrets: { player: secrets.rival, rival: secrets.player },
    history: history.map(turnEntry),
  };
}

const turnEntry = <Entry extends HistoryEntry>(entry: Entry): Entry => ({
  ...entry,
  side: otherSide(entry.side),
});

const turnResult = ({ winner, reason, reportedBy }: GameResult): GameResult => ({
  winner: winner && otherSide(winner),
  reason,
  ...(reportedBy && { reportedBy: otherSide(reportedBy) }),
});
