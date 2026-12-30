// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  type Action,
  applyAction,
  applyPlayerAction,
  type GameState,
  MAX_MESSAGE_LENGTH,
  type PlayerAction,
  type RejectionCode,
} from "./index";
import { type Driver, newGame, started } from "./testing";

const longest = "a".repeat(MAX_MESSAGE_LENGTH);
const now = 1_000;

/** One game waiting at each step, all on frozen states so any mutation throws. */
const games = (): Record<string, Driver> => ({
  choosing: newGame({ mode: "ai" }),
  asking: started({ mode: "ai" }),
  answering: started({ mode: "ai" }).do("player", { type: "ask", text: "Tall?" }),
  reviewing: started({ mode: "ai" })
    .do("player", { type: "ask", text: "Tall?" })
    .do("rival", { type: "answer", text: "Yes" }),
  lowering: started({ mode: "ai" }).round(),
});

const MALFORMED: [string, unknown, RejectionCode][] = [
  ["nothing", undefined, "malformed_action"],
  ["null", null, "malformed_action"],
  ["a text", "accept", "malformed_action"],
  ["a list", ["accept"], "malformed_action"],
  ["no type", {}, "unknown_action"],
  ["a type that doesn't exist", { type: "dance" }, "unknown_action"],
  ["a type inherited by every object", { type: "constructor" }, "unknown_action"],
  ["a question without text", { type: "ask" }, "malformed_action"],
  ["a question that is a number", { type: "ask", text: 7 }, "malformed_action"],
  ["an answer that is an object", { type: "answer", text: {} }, "malformed_action"],
  ["a request that is null", { type: "requestBetter", text: null }, "malformed_action"],
  ["a clearer question that is a list", { type: "askToClarify", text: [] }, "malformed_action"],
  ["a ready-made question that doesn't exist", { type: "askReady", question: "hairColor:purple" }, "malformed_action"],
  ["a ready-made question with a name of every object", { type: "askReady", question: "constructor" }, "malformed_action"],
  ["an answer that is neither yes nor no", { type: "answerReady", answer: "maybe" }, "malformed_action"],
  ["a guess at nothing", { type: "guess" }, "malformed_action"],
  ["a choice that is a number", { type: "choose", character: 5 }, "malformed_action"],
  ["an extra field", { type: "accept", side: "rival" }, "malformed_action"],
  ["a card without a position", { type: "setCard", down: true }, "invalid_position"],
  ["a card neither up nor down", { type: "setCard", position: 0 }, "invalid_position"],
];

describe("an action that doesn't match", () => {
  it.each(MALFORMED)("%s is rejected at every step, without changing the game", (_, value, code) => {
    for (const { state } of Object.values(games())) {
      const before = JSON.stringify(state);
      for (const side of ["player", "rival"] as const) {
        for (const apply of [applyAction as typeof applyPlayerAction, applyPlayerAction]) {
          const result = apply(state, side, value, { now });
          expect(result).toEqual({ ok: false, state, rejection: { code } });
          expect(result.state).toBe(state);
        }
      }
      expect(JSON.stringify(state)).toBe(before);
    }
  });
});

it("a finished game rejects everything for being over, whatever was sent", () => {
  const { state } = started().do("player", { type: "guess", character: "id-00" });
  for (const apply of [applyAction as typeof applyPlayerAction, applyPlayerAction]) {
    for (const value of [null, { type: "accept" }, { type: "setCard", position: -1, down: true }]) {
      const result = apply(state, "player", value, { now });
      expect(result).toEqual({ ok: false, state, rejection: { code: "game_ended" } });
    }
  }
});

describe("an action from a person", () => {
  it.each(["ask", "answer", "requestBetter", "askToClarify"] as const)(
    "has a limit for the text of %s",
    (type) => {
      const steps = { ask: "asking", answer: "answering", requestBetter: "reviewing", askToClarify: "answering" };
      const { state } = games()[steps[type]]!;
      const side = type === "answer" || type === "askToClarify" ? "rival" : "player";
      expect(applyPlayerAction(state, side, { type, text: longest }, { now }).ok).toBe(true);
      expect(applyPlayerAction(state, side, { type, text: `${longest}a` }, { now })).toEqual({
        ok: false,
        state,
        rejection: { code: "message_too_long" },
      });
    },
  );

  it("can't be one that only the system may send", () => {
    const timed = started({ timerMinutes: 1 });
    const away = started().do("player", { type: "disconnect" });
    const chosen = newGame()
      .do("player", { type: "choose", character: "id-05" })
      .do("rival", { type: "choose", character: "id-00" });
    const system: [GameState, Action][] = [
      [chosen.state, { type: "start" }],
      [timed.state, { type: "tick" }],
      [timed.state, { type: "disconnect" }],
      [away.state, { type: "reconnect" }],
      [away.state, { type: "report" }],
      [games().asking!.state, { type: "abandon" }],
      [games().asking!.state, { type: "giveUp" }],
      [games().asking!.state, { type: "invalidMessage" }],
    ];
    for (const [state, action] of system) {
      const later = { now: timed.now + 60_000 };
      expect(applyPlayerAction(state, "player", action, later)).toEqual({
        ok: false,
        state,
        rejection: { code: "unknown_action" },
      });
      // The system still can.
      expect(applyAction(state, "player", action, later).ok).toBe(true);
    }
  });

  it("follows the same rules as always once it matches", () => {
    const game = started({ mode: "ai" });
    const steps: ["player" | "rival", PlayerAction][] = [
      ["player", { type: "ask", text: "Tall?" }],
      ["rival", { type: "askToClarify" }],
      ["player", { type: "ask", text: "Taller than most?" }],
      ["rival", { type: "answer", text: "Yes" }],
      ["player", { type: "requestBetter" }],
      ["rival", { type: "dontKnow" }],
      ["player", { type: "ask", text: "Bald?" }],
      ["rival", { type: "answer", text: "No" }],
      ["player", { type: "accept" }],
      ["player", { type: "setCard", position: 3, down: true }],
      ["player", { type: "ask", text: "Too late?" }],
      ["player", { type: "surrender" }],
      ["player", { type: "claimWin" }],
      ["player", { type: "endTurn" }],
      ["rival", { type: "ask", text: " " }],
      ["rival", { type: "guess", character: "nobody" }],
      ["rival", { type: "guess", character: "id-05" }],
      ["player", { type: "endTurn" }],
    ];
    const codes: string[] = [];
    for (const [side, action] of steps) {
      const result = applyPlayerAction(game.state, side, action, { now: game.now });
      expect(result).toEqual(game.try(side, action));
      if (result.ok) game.state = result.state;
      else codes.push(result.rejection.code);
    }
    expect(codes).toEqual([
      "wrong_phase",
      "surrender_not_offered",
      "claim_not_available",
      "empty_message",
      "unknown_character",
      "game_ended",
    ]);
    expect(game.state.result).toEqual({ winner: "rival", reason: "correct_guess" });
  });
});

it("leaves the length of the AI's texts to the check of its replies", () => {
  const { state } = games().answering!;
  const text = `${longest} and more`;
  expect(applyAction(state, "rival", { type: "answer", text }, { now })).toMatchObject({
    ok: true,
    state: { history: [{ answers: [text] }] },
  });
});
