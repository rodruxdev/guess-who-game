import { otherSide, type Side } from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";
import type { Match } from "./match";

interface Answered {
  readonly question: string;
  readonly answer: string;
}

/**
 * The answer of the rival that a message has, with the question of the person. Null if the message is
 * anything else. The rules keep the questions and the chat keeps the messages, both in order, so this goes
 * through them at the same time.
 */
export function answerIn({ messages, state }: Match, messageId: string): Answered | null {
  let next = 0;
  /** Moves to the message where this side said it. */
  function find(side: Side, text: string): ChatMessage | undefined {
    const at = messages.findIndex(
      (message, index) => index >= next && message.role === side && "text" in message && message.text === text,
    );
    if (at >= 0) next = at + 1;
    return messages[at];
  }

  for (const entry of state.history) {
    if (entry.type !== "question") continue;
    const { side, text: question, answers, requests } = entry;
    find(side, question);
    for (const [index, answer] of answers.entries()) {
      const message = find(otherSide(side), answer);
      if (side === "player" && message?.id === messageId) return { question, answer };
      find(side, requests[index] ?? "");
    }
  }
  return null;
}
