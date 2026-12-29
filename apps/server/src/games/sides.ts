import {
  type GameState,
  type GameSummary,
  type GameView,
  otherSide,
  type Side,
  summarize,
  turnSummaryAround,
  turnViewAround,
  viewFor,
} from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";
import type { Match } from "./match";

/**
 * What each side of a game receives, where they are always the "player". So who has the side "rival" in
 * the state gets everything turned around.
 */

export function viewOf(state: GameState, side: Side): GameView {
  const view = viewFor(state, side);
  return side === "player" ? view : turnViewAround(view);
}

/** Null until the game ends. `mismatches` are the answers of the side "player" that weren't true. */
export function summaryOf(state: GameState, side: Side, mismatches: readonly number[] = []): GameSummary | null {
  const summary = summarize(state, mismatches);
  return side === "player" ? summary : summary && turnSummaryAround(summary);
}

export const messagesFor = ({ messages }: Pick<Match, "messages">, side: Side): readonly ChatMessage[] =>
  side === "player" ? messages : messages.map(turnMessageAround);

function turnMessageAround(message: ChatMessage): ChatMessage {
  if (message.role !== "system") return { ...message, role: otherSide(message.role) };
  if (message.key === "event.turnStarted") {
    return { ...message, params: { ...message.params, side: otherSide(message.params.side) } };
  }
  if (message.key === "event.guessed") {
    return { ...message, params: { ...message.params, side: otherSide(message.params.side) } };
  }
  if (message.key === "event.ended") {
    const { winner, reason } = message.params;
    return { ...message, params: { winner: winner === "none" ? winner : otherSide(winner), reason } };
  }
  // The cards that the simple rival or the AI moved, and nobody else sees those games.
  return message;
}
