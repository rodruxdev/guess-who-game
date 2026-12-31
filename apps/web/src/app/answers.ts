import type { GameMessage } from "@whox-that/core/protocol";

/** An answer of the rival to a question of the person. */
export interface RivalAnswer {
  readonly messageId: string;
  /** The id of the question in the history, and which of its answers this is. */
  readonly questionId: number;
  readonly index: number;
  readonly question: string;
  readonly answer: string;
}

/**
 * The answers that can be reported. "I don't know" and a request for a clearer question aren't in the history as
 * answers. The history doesn't say which message each answer is, but both are in order, so this goes through them
 * at the same time. The server does the same in apps/server/src/games/answers.ts.
 */
export function answersToReport(game: Pick<GameMessage, "hasAiAnswers" | "messages" | "view">): readonly RivalAnswer[] {
  const { hasAiAnswers, messages, view } = game;
  if (!hasAiAnswers) return [];
  const found: RivalAnswer[] = [];
  let next = 0;
  /** Moves to the message where this side said it, and gives its id. */
  function find(side: "player" | "rival", text: string): string | undefined {
    const at = messages.findIndex(
      (message, index) => index >= next && message.role === side && "text" in message && message.text === text,
    );
    if (at >= 0) next = at + 1;
    return messages[at]?.id;
  }

  for (const entry of view.history) {
    if (entry.type !== "question") continue;
    const { id: questionId, side, text: question, answers, requests } = entry;
    find(side, question);
    for (const [index, answer] of answers.entries()) {
      const messageId = find(side === "player" ? "rival" : "player", answer);
      if (side === "player" && messageId) found.push({ messageId, questionId, index, question, answer });
      find(side, requests[index] ?? "");
    }
  }
  return found;
}
