import type { FinishedGame } from "../records";
import type { Match } from "./match";

/** What the state of the rules doesn't have. */
export type AboutGame = Pick<FinishedGame, "rival" | "language" | "endedAt" | "ai">;

/**
 * What is kept of the game that ended between these two moments, or nothing. A game that never started
 * isn't kept.
 */
export function finishedGame(before: Match | null, after: Match | null, about: AboutGame): readonly FinishedGame[] {
  if (!before || before.id !== after?.id) return [];
  const { phase } = before.state;
  const { result, callMode, turnNumber } = after.state;
  if (phase === "choosing" || phase === "ended" || result === null) return [];
  const { winner, reason } = result;
  const isRival = winner === "rival" && about.rival !== "friend";
  return [
    {
      type: "game",
      id: after.id,
      ...about,
      callMode,
      winner: winner && (isRival ? "rival" : "person"),
      reason,
      turns: turnNumber,
    },
  ];
}
