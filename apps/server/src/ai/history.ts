import type { GameView, QuestionEntry } from "@whox-that/core/game";

/* What each job receives of the game. The texts of the person are in here, and never in the prompts. */

/** All that both sides have said, in order. */
export function chatOf({ side, history }: GameView) {
  return history.flatMap((entry) => {
    if (entry.type !== "question") return [];
    const [asker, other] = entry.side === side ? ["you", "person"] : ["person", "you"];
    const said = [{ who: asker, does: "asks", text: entry.text }];
    entry.answers.forEach((text, i) => {
      said.push({ who: other, does: "answers", text });
      const request = entry.requests[i];
      if (request !== undefined) said.push({ who: asker, does: "asks for a better answer", text: request });
    });
    if (entry.outcome === "unknown") said.push({ who: other, does: "can't answer", text: "" });
    if (entry.outcome === "unclear") {
      said.push({ who: other, does: "asks for a clearer question", text: entry.clarification ?? "" });
    }
    return said;
  });
}

const ownQuestions = ({ side, history }: GameView) =>
  history.filter((entry): entry is QuestionEntry => entry.type === "question" && entry.side === side);

export const answeredQuestions = (view: GameView) => ownQuestions(view).filter(({ answers }) => answers.length > 0);

/** Its own questions and what the person answered. Nothing about the rest of the chat. */
export const questionsOf = (view: GameView) =>
  ownQuestions(view).map(({ id, text, answers, outcome, clarification }) => ({
    number: id,
    question: text,
    answers,
    outcome,
    clarification,
  }));

export const wrongGuesses = ({ side, history }: GameView) =>
  history.flatMap((entry) => (entry.type === "guess" && entry.side === side ? [entry.character] : []));
