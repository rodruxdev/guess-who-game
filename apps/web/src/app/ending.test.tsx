import { render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";
import type { GameResult, GameSummary } from "@whox-that/core/game";
import { createI18n } from "../i18n";
import { BRAM, MIRA } from "@whox-that/core/rival/testing";
import { gameMessage } from "../session/testing";
import { EndingScreen } from "./EndingScreen";

function show(result: GameResult, history: GameSummary["history"] = [], ownUnknown = 0) {
  const { view, ...message } = gameMessage();
  const game = { ...message, view: { ...view, own: { ...view.own, unknownCount: ownUnknown }, messageLimit: 100 } };
  const summary: GameSummary = { result, secrets: { player: MIRA.id, rival: BRAM.id }, history };
  render(
    <I18nextProvider i18n={createI18n("en")}>
      <EndingScreen
        game={game}
        summary={summary}
        isEntering={false}
        error={null}
        reports={{ isReported: () => false, report: vi.fn() }}
        isClosed={false}
        isBlocked={false}
        isLost={false}
        onAgain={vi.fn()}
        onHome={vi.fn()}
      />
    </I18nextProvider>,
  );
}

describe("the ending", () => {
  it.each<[GameResult, number, string, string]>([
    [{ winner: "player", reason: "correct_guess" }, 0, "You win", "You found the rival's character."],
    [{ winner: "rival", reason: "correct_guess" }, 0, "You lose", "The rival found your character first."],
    [{ winner: "rival", reason: "surrender" }, 0, "You lose", "You surrendered."],
    [{ winner: "rival", reason: "abandoned" }, 0, "You lose", "The game was left, so it counts as a loss."],
    [{ winner: null, reason: "unknown_answers" }, 10, "It's a draw", 'You answered "I don\'t know" 10 times.'],
    [{ winner: null, reason: "unknown_answers" }, 2, "It's a draw", 'The rival answered "I don\'t know" 10 times.'],
    [{ winner: null, reason: "no_discards" }, 0, "It's a draw", "The rival didn't lower any cards for 3 of its turns in a row."],
    [{ winner: null, reason: "message_limit" }, 0, "It's a draw", "The chat reached its limit of 100 messages."],
  ])("explains %o", (result, unknown, title, why) => {
    show(result, [], unknown);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeVisible();
    expect(screen.getByText(why)).toBeVisible();
    expect(screen.getByRole("figure", { name: "The rival's character" })).toHaveTextContent("Bram Oldfield");
  });

  it("lists every question and guess, and marks only the answers that didn't match", () => {
    const question = { type: "question", turnNumber: 1, requests: [], outcome: "accepted" } as const;
    show({ winner: "rival", reason: "surrender" }, [
      { ...question, id: 1, side: "player", text: "Is it old?", answers: ["Hm", "Yes"], markedAsNotMatching: false },
      { ...question, id: 2, side: "rival", text: "Is it bald?", answers: ["Yes"], markedAsNotMatching: true },
      { ...question, id: 3, side: "rival", text: "Is it brave?", answers: [], outcome: "unknown", markedAsNotMatching: false },
      { type: "guess", id: 4, turnNumber: 2, side: "player", character: "c-extrac", correct: false },
    ]);
    const items = within(screen.getByRole("list", { name: "Questions and guesses" })).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent("You asked");
    expect(items[0]).toHaveTextContent("Better answer: Yes");
    expect(items[1]).toHaveTextContent("This answer didn't match your character");
    expect(items[0]).not.toHaveTextContent("didn't match");
    expect(items[2]).toHaveTextContent('The answer was "I don\'t know".');
    expect(items[3]).toHaveTextContent("ExtraC");
    expect(items[3]).toHaveTextContent("Wrong");
    expect(screen.getByText(/1 of your answers didn't match/)).toBeVisible();
  });
});
