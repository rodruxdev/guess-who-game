import { describe, expect, it } from "vitest";
import { summarize, UNKNOWN_DRAW, viewFor } from "./index";
import { type Driver, NAMES, newGame, started } from "./testing";

const ask = { type: "askReady", question: "hairColor:brown" } as const;
const yes = { type: "answerReady", answer: "yes" } as const;
const no = { type: "answerReady", answer: "no" } as const;
const dontKnow = { type: "dontKnow" } as const;
const written = { type: "ask", text: "Long hair?" } as const;

const entry = { type: "ready", turnNumber: 1, side: "player", question: "hairColor:brown" };
const viewOf = (game: Driver) => viewFor(game.state, "player");

describe("a ready-made question", () => {
  it.each([yes, no])("goes from the answer $answer to the cards of the person who asked", (answer) => {
    const game = started().do("player", ask);
    expect(game.events).toEqual([{ type: "askedReady", side: "player", question: "hairColor:brown" }]);
    expect(viewOf(game)).toMatchObject({
      phase: "answering",
      toAct: "rival",
      clarificationsLeft: 0,
      history: [{ ...entry, id: 1, answer: null }],
    });

    game.do("rival", answer);
    expect(game.events).toEqual([{ type: "answeredReady", side: "rival", answer: answer.answer }]);
    expect(viewOf(game)).toMatchObject({ phase: "lowering", toAct: "player", canGuess: true, messageCount: 2 });
    expect(viewOf(game).history).toEqual([{ ...entry, id: 1, answer: answer.answer }]);

    game.do("player", { type: "setCard", position: 3, down: true }).do("player", { type: "endTurn" });
    expect(viewOf(game)).toMatchObject({ phase: "asking", turn: "rival", turnNumber: 2 });
  });

  it("without an answer that they know, leaves the turn to the person who asked", () => {
    const game = started().do("player", ask).do("rival", dontKnow);
    expect(game.events).toEqual([{ type: "didNotKnow", side: "rival", count: 1 }]);
    expect(viewOf(game)).toMatchObject({ phase: "asking", toAct: "player", turnNumber: 1, messageCount: 2 });

    game.do("player", ask).do("rival", yes);
    expect(viewOf(game).history).toEqual([
      { ...entry, id: 1, answer: "dontKnow" },
      { ...entry, id: 2, answer: "yes" },
    ]);
  });

  it("ends the game after too many that they don't know", () => {
    const game = started();
    for (let count = 0; count < UNKNOWN_DRAW; count++) game.do("player", ask).do("rival", dontKnow);
    expect(viewOf(game).result).toEqual({ winner: null, reason: "unknown_answers" });
    expect(summarize(game.state)?.history).toHaveLength(UNKNOWN_DRAW);
    expect(summarize(game.state)?.history[0]).toEqual({ ...entry, id: 1, answer: "dontKnow" });
  });

  it("has no answer if the time ends first, and the person who asked can ask again", () => {
    const game = started({ timerMinutes: 1 }).do("player", ask);
    game.now += 60_000;
    game.do("player", { type: "tick" });
    expect(viewOf(game)).toMatchObject({ phase: "asking", toAct: "player", other: { missedTurns: 1 } });
    expect(viewOf(game).history).toEqual([{ ...entry, id: 1, answer: null }]);

    // Both steps show that the person is there.
    game.do("player", ask).do("rival", no);
    expect(viewOf(game).other.missedTurns).toBe(0);
    game.do("player", { type: "endTurn" });
    game.now += 60_000;
    game.do("rival", { type: "tick" }).do("player", { type: "endTurn" });
    expect(viewOf(game).other.missedTurns).toBe(1);
    game.do("rival", ask);
    expect(viewOf(game).other.missedTurns).toBe(0);
  });

  it("is never a guess, whatever the names of the characters are", () => {
    started({ names: { ...NAMES, "id-03": ["Brown"] } }).do("player", ask);
  });

  it("is only for its step and its side", () => {
    started()
      .rejects("rival", ask, "not_your_turn")
      .rejects("rival", yes, "wrong_phase")
      .do("player", ask)
      .rejects("player", yes, "not_your_turn")
      .rejects("player", ask, "wrong_phase")
      .do("rival", yes)
      .rejects("rival", no, "wrong_phase")
      .rejects("player", { type: "accept" }, "wrong_phase");
  });

  it("is only between two people who use the chat", () => {
    started({ mode: "ai" }).rejects("player", ask, "human_games_only").do("player", written).rejects("rival", yes, "wrong_phase");
    started({ callMode: true }).rejects("player", ask, "wrong_phase").rejects("player", yes, "wrong_phase");
  });

});

describe("between two people, a text", () => {
  const steps: [string, () => Driver][] = [
    ["choosing", () => newGame()],
    ["asking", () => started()],
    ["answering", () => started().do("player", ask)],
    ["lowering", () => started().do("player", ask).do("rival", yes)],
    ["calling", () => started({ callMode: true })],
  ];

  it.each(steps)("is refused while %s, whoever sends it and whatever it is", (phase, at) => {
    const game = at();
    expect(viewOf(game).phase).toBe(phase);
    for (const type of ["ask", "answer", "requestBetter", "askToClarify"] as const) {
      for (const side of ["player", "rival"] as const) {
        for (const text of ["Hello", ""]) game.rejects(side, { type, text }, "ai_games_only");
      }
    }
  });

  it("isn't needed, and its steps without one don't exist either", () => {
    started()
      .do("player", ask)
      .rejects("rival", { type: "askToClarify" }, "clarify_not_available")
      .do("rival", yes)
      .rejects("player", { type: "requestBetter" }, "wrong_phase");
  });
});
