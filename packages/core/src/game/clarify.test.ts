import { describe, expect, it } from "vitest";
import { viewFor } from "./index";
import { newGame, started } from "./testing";

const ask = { type: "ask", text: "Is it like that?" } as const;
const clarify = { type: "askToClarify", text: "What do you mean by that?" } as const;

describe("asking for a clearer question", () => {
  it("gives the asker the same turn back without counting it as invalid or unknown", () => {
    const game = started({ mode: "ai" }).do("player", ask);
    expect(viewFor(game.state, "rival").clarificationsLeft).toBe(2);
    game.do("rival", clarify);
    expect(game.events).toEqual([{ type: "clarifyRequested", side: "rival", text: clarify.text }]);
    expect(viewFor(game.state, "player")).toMatchObject({
      phase: "asking",
      turn: "player",
      toAct: "player",
      turnNumber: 1,
      invalidCount: 0,
      messageCount: 2,
      other: { unknownCount: 0 },
      history: [{ text: ask.text, answers: [], outcome: "unclear", clarification: clarify.text }],
    });
    game.do("player", ask).do("rival", { type: "answer", text: "Yes" });
  });

  it("is capped at 2 per turn, then only an answer or I don't know is left", () => {
    const game = started({ mode: "ai" }).do("player", ask).do("rival", clarify);
    game.do("player", ask).do("rival", { type: "askToClarify" }).do("player", ask);
    expect(viewFor(game.state, "rival").clarificationsLeft).toBe(0);
    game.rejects("rival", clarify, "clarify_not_available");
    // "I don't know" keeps the same turn, so it doesn't renew the cap.
    game.do("rival", { type: "dontKnow" }).do("player", ask);
    game.rejects("rival", clarify, "clarify_not_available");
    game.do("rival", { type: "answer", text: "Yes" }).do("player", { type: "accept" });
    game.do("player", { type: "endTurn" }).do("rival", ask).do("player", clarify);
    expect(viewFor(game.state, "rival")).toMatchObject({ phase: "asking", turn: "rival" });
  });

  it("is only for the answering side, before its first answer", () => {
    const game = started({ mode: "ai" })
      .rejects("rival", clarify, "wrong_phase")
      .do("player", ask)
      .rejects("player", clarify, "not_your_turn")
      .do("rival", { type: "answer", text: "Sort of" })
      .do("player", { type: "requestBetter" });
    expect(viewFor(game.state, "rival").clarificationsLeft).toBe(0);
    game.rejects("rival", clarify, "clarify_not_available");
  });

  it("blocks the answerer's own name", () => {
    started({ mode: "ai" })
      .do("player", ask)
      .rejects("rival", { type: "askToClarify", text: "About Katara?" }, "names_secret");
  });

  it("doesn't count a turn with only unclear questions as an idle AI turn", () => {
    const game = started({ mode: "ai" }).playTurn();
    for (let turn = 0; turn < 4; turn++) {
      game.do("rival", ask).do("player", clarify);
      game.do("rival", { type: "guess", character: "id-09" }).playTurn();
    }
    expect(viewFor(game.state, "player").phase).toBe("asking");
  });
});

describe("an AI game that isn't finished", () => {
  it.each([
    ["is a draw if the person went away", "abandon", { winner: null, reason: "abandoned" }],
    ["is a loss if the person gave up, also when the rules didn't offer it", "giveUp", { winner: "rival", reason: "surrender" }],
  ] as const)("%s", (_, type, result) => {
    for (const game of [started({ mode: "ai" }), newGame({ mode: "ai" })]) {
      expect(viewFor(game.state, "player").own.canSurrender).toBe(false);
      game.do("player", { type });
      expect(game.events).toEqual([{ type: "ended", result }]);
      expect(viewFor(game.state, "player")).toMatchObject({ phase: "ended", result });
    }
    started().rejects("player", { type }, "ai_games_only");
  });
});
