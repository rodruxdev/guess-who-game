import type { GameView, QuestionEntry } from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";

export type Step =
  | "ask"
  | "askAgain"
  | "waitAnswer"
  | "waitBetter"
  | "review"
  | "lower"
  | "lastCard"
  | "rivalThinks"
  | "answer"
  | "answerBetter"
  | "rivalLowers"
  /** The simple rival didn't respond. */
  | "failed"
  /** The AI didn't respond, and the person chooses who goes on. */
  | "stopped"
  /** The same, but the AI can't play until tomorrow. */
  | "resting";

/** What the game is waiting for, from the player's side. */
export function stepOf({ view, rival, rivalTyping }: Pick<GameMessage, "view" | "rival" | "rivalTyping">): Step {
  if (rival.type === "ai" && rival.hasStopped) return rival.isResting ? "resting" : "stopped";
  // The server has given up asking the simple rival. This is the only sign.
  if (rival.type === "simple" && view.toAct === "rival" && !rivalTyping) return "failed";
  const last = view.history.at(-1);
  const question: QuestionEntry | null = last?.type === "question" ? last : null;
  const isRetry = (question?.requests.length ?? 0) > 0;
  if (view.turn === "player") {
    if (view.phase === "asking") {
      // A guess always ends the turn, so this one was a question.
      return last?.turnNumber === view.turnNumber ? "askAgain" : "ask";
    }
    if (view.phase === "answering") return isRetry ? "waitBetter" : "waitAnswer";
    if (view.phase === "reviewing") return "review";
    return view.own.upCount === 1 ? "lastCard" : "lower";
  }
  if (view.phase === "asking") return "rivalThinks";
  if (view.phase === "answering") return isRetry ? "answerBetter" : "answer";
  return "rivalLowers";
}

/** Another one in each step, so a text that was written for one isn't sent in the next. */
export const momentOf = ({ turnNumber, phase, history }: GameView): string =>
  `${turnNumber}/${phase}/${history.length}`;

/** Steps where only the rival can go on. */
export const isWaiting = (step: Step): boolean =>
  ["waitAnswer", "waitBetter", "rivalThinks", "rivalLowers"].includes(step);

/** Steps where the player chooses who goes on, because the AI has stopped. */
export const isChoosingRival = (step: Step): boolean => step === "stopped" || step === "resting";

/** The friend has no connection, or has missed too many turns. */
export const isAway = ({ other, claimWinAt }: GameView): boolean => !other.connected || claimWinAt !== null;

/** Steps where the player writes, and whether it is a question or an answer. */
export function writingAt(step: Step): "question" | "answer" | null {
  if (step === "ask" || step === "askAgain") return "question";
  return step === "answer" || step === "answerBetter" ? "answer" : null;
}
