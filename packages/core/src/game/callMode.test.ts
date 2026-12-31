import { describe, expect, it } from "vitest";
import { type Action, createRematch, viewFor } from "./index";
import { Driver, newGame, seeded, started } from "./testing";

const MINUTE = 60_000;
const SIDES = ["player", "rival"] as const;
const wrong = { type: "guess", character: "id-09" } as const;

describe("call mode", () => {
  it("starts without turns or a timer, and the view says it from the beginning", () => {
    const game = newGame({ callMode: true });
    expect(viewFor(game.state, "rival")).toMatchObject({ callMode: true, phase: "choosing", canGuess: false });
    game.rejects("player", wrong, "wrong_phase");
    game.do("player", { type: "choose", character: "id-05" });
    game.do("rival", { type: "choose", character: "id-00" }).do("player", { type: "start" });
    expect(game.events).toEqual([]);
    for (const side of SIDES) {
      expect(viewFor(game.state, side)).toMatchObject({
        callMode: true,
        phase: "calling",
        toAct: null,
        turnNumber: 0,
        deadline: null,
        canGuess: true,
      });
    }
    expect(viewFor(started().state, "player").callMode).toBe(false);
  });

  it("lets both sides move their own cards at any time", () => {
    const game = started({ callMode: true });
    game.do("rival", { type: "setCard", position: 4, down: true });
    expect(game.events).toEqual([{ type: "cardMoved", side: "rival", position: 4, down: true }]);
    game.do("player", { type: "setCard", position: 9, down: true });
    game.do("rival", { type: "setCard", position: 4, down: false });
    const view = viewFor(game.state, "player");
    expect([view.own.upCount, view.other.upCount]).toEqual([23, 24]);
  });

  it("shows a wrong guess to both sides, and changes nothing else", () => {
    const game = started({ callMode: true });
    for (const side of [...SIDES, ...SIDES]) {
      const before = game.state;
      game.do(side, wrong);
      const event = { side, character: "id-09", correct: false };
      expect(game.events).toEqual([{ type: "guessed", ...event }]);
      const id = before.history.length + 1;
      const entry = { type: "guess", id, turnNumber: 0, ...event };
      expect(game.state).toEqual({ ...before, history: [...before.history, entry] });
      expect(viewFor(game.state, "player").history).toEqual(viewFor(game.state, "rival").history);
    }
    game.rejects("player", { type: "guess", character: "nobody" }, "unknown_character");
  });

  it.each([
    ["player", "id-00"],
    ["rival", "id-05"],
  ] as const)("ends when the %s guesses right", (side, character) => {
    const game = started({ callMode: true }).do(side, { type: "guess", character });
    const result = { winner: side, reason: "correct_guess" };
    expect(game.events).toEqual([
      { type: "guessed", side, character, correct: true },
      { type: "ended", result },
    ]);
    expect(viewFor(game.state, "player")).toMatchObject({ phase: "ended", result, canGuess: false });
  });

  it.each<Action>([
    { type: "choose", character: "id-01" },
    { type: "start" },
    { type: "askReady", question: "kind:human" },
    { type: "answerReady", answer: "yes" },
    { type: "dontKnow" },
    { type: "requestBetter" },
    { type: "askToClarify" },
    { type: "accept" },
    { type: "endTurn" },
  ])("has no $type", (action) => {
    const game = started({ callMode: true });
    for (const side of SIDES) game.rejects(side, action, "wrong_phase");
  });

  it("lets a side claim the win when the other is away for 2 minutes", () => {
    const game = started({ callMode: true }).do("rival", { type: "disconnect" });
    game.now += 2 * MINUTE - 1;
    game.rejects("player", { type: "claimWin" }, "claim_not_available");
    game.now += 1;
    game.do("player", { type: "claimWin" });
    expect(viewFor(game.state, "player").result).toEqual({ winner: "player", reason: "claimed" });
  });

  it("stays the same in a rematch", () => {
    const ended = started({ callMode: true }).do("player", { type: "guess", character: "id-00" });
    const game = new Driver(createRematch(ended.state, seeded(2)));
    expect(viewFor(game.state, "player")).toMatchObject({ callMode: true, phase: "choosing" });
    game.do("player", { type: "choose", character: "id-05" });
    game.do("rival", { type: "choose", character: "id-00" }).do("rival", { type: "start" });
    expect(viewFor(game.state, "player").phase).toBe("calling");
  });
});
