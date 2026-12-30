import type { Side } from "@whox-that/core/game";
import { accountOf, type FinishedGame, type Played } from "../records";
import type { Match } from "./match";

/** What the state of the rules doesn't have. */
export type AboutGame = Pick<FinishedGame, "rival" | "language" | "endedAt" | "ai"> & {
  /** The id of the person on each side, if there is one. */
  readonly people: Readonly<Partial<Record<Side, string>>>;
};

function playedBy(people: AboutGame["people"], winner: Side | null): readonly Played[] {
  return (["player", "rival"] as const).flatMap((side) => {
    const account = accountOf(people[side] ?? "");
    if (account === null) return [];
    return [{ account, result: winner === null ? "draw" : winner === side ? "win" : "loss" }];
  });
}

/**
 * What is kept of the game that ended between these two moments, or nothing. A game that never started
 * isn't kept.
 */
export function finishedGame(
  before: Match | null,
  after: Match | null,
  { people, ...about }: AboutGame,
): readonly FinishedGame[] {
  if (!before || before.id !== after?.id) return [];
  const { phase } = before.state;
  const { result, callMode, turnNumber } = after.state;
  if (phase === "choosing" || phase === "ended" || result === null) return [];
  const { winner, reason } = result;
  const isRival = winner === "rival" && about.rival !== "friend";
  // Nobody wins or draws a game that somebody reports.
  const accounts = reason === "reported" ? [] : playedBy(people, winner);
  return [
    {
      type: "game",
      id: after.id,
      ...about,
      callMode,
      winner: winner && (isRival ? "rival" : "person"),
      reason,
      turns: turnNumber,
      ...(accounts.length > 0 && { accounts }),
    },
  ];
}
