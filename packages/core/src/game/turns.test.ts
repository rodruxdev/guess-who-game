import { describe, expect, it } from "vitest";
import { type HistoryEntry, viewFor } from "./index";
import { started as startedGame } from "./testing";

/** Against the AI, the only games with texts. */
const started = (secrets?: Parameters<typeof startedGame>[1]) => startedGame({ mode: "ai" }, secrets);

const ask = { type: "ask", text: "Long hair?" } as const;
const answer = { type: "answer", text: "Sort of" } as const;
const better = { type: "requestBetter", text: "Longer than the shoulders?" } as const;
const lastEntry = (game: ReturnType<typeof started>): HistoryEntry | undefined =>
  viewFor(game.state, "player").history.at(-1);

describe("asking and answering", () => {
  it("goes through ask, answer, accept, lower and pass", () => {
    const game = started().do("player", ask);
    expect(game.events).toEqual([{ type: "asked", side: "player", text: "Long hair?" }]);
    expect(viewFor(game.state, "player")).toMatchObject({ phase: "answering", toAct: "rival" });

    game.do("rival", answer);
    expect(game.events).toEqual([{ type: "answered", side: "rival", text: "Sort of" }]);
    expect(viewFor(game.state, "player")).toMatchObject({ phase: "reviewing", toAct: "player" });

    game.do("player", { type: "accept" });
    expect(game.events).toEqual([{ type: "accepted", side: "player" }]);
    expect(viewFor(game.state, "player")).toMatchObject({ phase: "lowering", toAct: "player" });

    game.do("player", { type: "endTurn" });
    expect(game.events).toEqual([{ type: "turnStarted", side: "rival", turnNumber: 2 }]);
    expect(viewFor(game.state, "player")).toMatchObject({
      phase: "asking",
      turn: "rival",
      toAct: "rival",
      messageCount: 2,
      history: [
        {
          type: "question",
          id: 1,
          turnNumber: 1,
          side: "player",
          text: "Long hair?",
          answers: ["Sort of"],
          requests: [],
          outcome: "accepted",
        },
      ],
    });
  });

  it("rejects actions from the wrong side or in the wrong phase", () => {
    const guess = { type: "guess", character: "id-03" } as const;
    const game = started()
      .rejects("rival", ask, "not_your_turn")
      .rejects("rival", guess, "not_your_turn")
      .rejects("rival", answer, "wrong_phase")
      .rejects("player", { type: "accept" }, "wrong_phase")
      .do("player", ask)
      .rejects("player", { type: "endTurn" }, "not_your_turn")
      .rejects("player", answer, "not_your_turn")
      .rejects("player", { type: "dontKnow" }, "not_your_turn")
      .rejects("player", guess, "wrong_phase")
      .do("rival", answer)
      .rejects("rival", { type: "accept" }, "not_your_turn")
      .rejects("rival", better, "not_your_turn")
      .do("player", { type: "accept" })
      .rejects("rival", { type: "endTurn" }, "not_your_turn");
    game.rejects("player", { type: "dance" } as never, "unknown_action");
  });

  it("can end without a question, for players who talk outside the chat", () => {
    const game = started().do("player", { type: "endTurn" });
    expect(game.events).toEqual([{ type: "turnStarted", side: "rival", turnNumber: 2 }]);
    expect(viewFor(game.state, "player")).toMatchObject({
      phase: "asking",
      turn: "rival",
      messageCount: 0,
      history: [],
    });
    expect(viewFor(game.state, "player").own.missedTurns).toBe(0);
  });

  it("can end right after the answer, which accepts it", () => {
    const game = started().do("player", ask).do("rival", answer).do("player", { type: "endTurn" });
    expect(viewFor(game.state, "player")).toMatchObject({
      phase: "asking",
      turn: "rival",
      history: [{ outcome: "accepted" }],
    });
  });

  it("rejects empty questions and answers", () => {
    started()
      .rejects("player", { type: "ask", text: " \n" }, "empty_message")
      .do("player", ask)
      .rejects("rival", { type: "answer", text: "" }, "empty_message")
      .do("rival", { type: "answer", text: "👍" });
  });
});

describe("asking for a better answer", () => {
  it("allows 2 requests, then moves on with the last answer", () => {
    const game = started().do("player", ask).do("rival", answer);
    expect(viewFor(game.state, "player").requestsLeft).toBe(2);
    game.do("player", better);
    expect(game.events).toEqual([{ type: "betterRequested", side: "player", text: better.text }]);
    expect(viewFor(game.state, "player")).toMatchObject({ phase: "answering", requestsLeft: 1 });

    game.do("rival", answer).do("player", { type: "requestBetter" });
    expect(viewFor(game.state, "player").requestsLeft).toBe(0);
    game.do("rival", { type: "answer", text: "Yes" });
    expect(game.events).toEqual([
      { type: "answered", side: "rival", text: "Yes" },
      { type: "accepted", side: "player" },
    ]);
    expect(viewFor(game.state, "player")).toMatchObject({ phase: "lowering", messageCount: 6 });
    expect(lastEntry(game)).toMatchObject({
      answers: ["Sort of", "Sort of", "Yes"],
      requests: [better.text, ""],
      outcome: "accepted",
    });
    game.rejects("player", better, "wrong_phase");
  });

  it("starts again with 2 requests on the next question", () => {
    const game = started().do("player", ask).do("rival", answer).do("player", better);
    game.do("rival", answer).do("player", { type: "accept" }).do("player", { type: "endTurn" });
    game.do("rival", ask).do("player", answer);
    expect(viewFor(game.state, "rival").requestsLeft).toBe(2);
  });
});

describe("raising and lowering cards", () => {
  const setCard = (position: number, down: boolean) => ({ type: "setCard", position, down }) as const;

  it("lets each side move only its own cards, in any phase and turn", () => {
    const game = started().do("rival", setCard(4, true));
    expect(game.events).toEqual([{ type: "cardMoved", side: "rival", position: 4, down: true }]);
    game.do("player", ask).do("player", setCard(9, true)).do("rival", answer);
    game.do("rival", setCard(4, false)).do("player", { type: "accept" }).do("rival", setCard(5, true));
    const view = viewFor(game.state, "player");
    expect(view.own.cards.flatMap((card, i) => (card.down ? [i] : []))).toEqual([9]);
    expect(view.other.down.flatMap((down, i) => (down ? [i] : []))).toEqual([5]);
    expect([view.own.upCount, view.other.upCount]).toEqual([23, 23]);
    expect(view.phase).toBe("lowering");
  });

  it("rejects a position off the board and a card already there", () => {
    const game = started();
    for (const position of [-1, 24, 1.5, NaN, "0" as never]) {
      game.rejects("player", setCard(position, true), "invalid_position");
    }
    game.rejects("player", setCard(0, false), "card_unchanged");
    game.rejects("player", setCard(0, "yes" as never), "invalid_position");
  });
});

describe("guessing", () => {
  it("wins with the rival's secret", () => {
    const game = started().do("player", { type: "guess", character: "id-00" });
    const result = { winner: "player", reason: "correct_guess" };
    expect(game.events).toEqual([
      { type: "guessed", side: "player", character: "id-00", correct: true },
      { type: "ended", result },
    ]);
    expect(viewFor(game.state, "rival")).toMatchObject({ phase: "ended", toAct: null, result });
    game.rejects("rival", ask, "game_ended").rejects(
      "rival",
      { type: "setCard", position: 0, down: true },
      "game_ended",
    );
  });

  it("passes the turn when wrong", () => {
    const game = started();
    expect(viewFor(game.state, "player").canGuess).toBe(true);
    expect(viewFor(game.state, "rival").canGuess).toBe(false);
    game.rejects("player", { type: "guess", character: "nobody" }, "unknown_character");
    game.do("player", { type: "guess", character: "id-05" });
    expect(game.events).toEqual([
      { type: "guessed", side: "player", character: "id-05", correct: false },
      { type: "turnStarted", side: "rival", turnNumber: 2 },
    ]);
    expect(lastEntry(game)).toEqual({
      type: "guess",
      id: 1,
      turnNumber: 1,
      side: "player",
      character: "id-05",
      correct: false,
    });
    expect(viewFor(game.state, "player").messageCount).toBe(0);
  });

  it("is allowed after the answer with any number of cards up, and ends the turn when wrong", () => {
    const guess = { type: "guess", character: "id-03" } as const;
    const game = started().round();
    expect(viewFor(game.state, "player")).toMatchObject({ phase: "lowering", canGuess: true });
    game.rejects("rival", guess, "not_your_turn").do("player", guess);
    expect(viewFor(game.state, "player")).toMatchObject({ phase: "asking", turn: "rival" });
  });

  it("accepts the answer when it comes before accepting it", () => {
    const game = started().do("player", ask).do("rival", answer);
    expect(viewFor(game.state, "player").canGuess).toBe(true);
    game.do("player", { type: "guess", character: "id-00" });
    const { result, history } = viewFor(game.state, "player");
    expect(result).toEqual({ winner: "player", reason: "correct_guess" });
    expect(history[0]).toMatchObject({ type: "question", outcome: "accepted" });
  });
});

describe("messages with a character's name", () => {
  // The rival's secret is id-00, "Katara".
  it.each(["It's Katara", "KATARA!", "kátàra", "(Katara's braid)", "Kat\u200bara", "Ｋatara"])(
    "blocks the answer %j",
    (text) => {
      started().do("player", ask).rejects("rival", { type: "answer", text }, "names_secret");
    },
  );

  it("matches every name of the answerer's secret, as whole words", () => {
    const game = started({ player: "id-05", rival: "id-01" }).do("player", ask);
    for (const text of ["jose nandu", "JOSÉ  ÑANDÚ", "Soy Pepe."]) {
      game.rejects("rival", { type: "answer", text }, "names_secret");
    }
    game.do("rival", { type: "answer", text: "Pepper, José and Katara" });
    started({ player: "id-05", rival: "id-02" })
      .do("player", ask)
      .rejects("rival", { type: "answer", text: "ty-lee" }, "names_secret");
  });

  it("also blocks a name in a better answer", () => {
    started()
      .do("player", ask)
      .do("rival", answer)
      .do("player", better)
      .rejects("rival", { type: "answer", text: "Katara" }, "names_secret");
  });

  it("treats a question naming any character as a guess to confirm, whatever the secret", () => {
    const text = "Is it katara or Ty Lee?";
    const rejection = { code: "guess_needs_confirmation", characters: ["id-00", "id-02"] } as const;
    for (const rival of ["id-00", "id-02", "id-09"]) {
      const game = started({ player: "id-05", rival });
      game.rejects("player", { type: "ask", text }, rejection);
      game.do("player", ask).do("rival", answer);
      game.rejects("player", { type: "requestBetter", text }, rejection);
    }
  });
});
