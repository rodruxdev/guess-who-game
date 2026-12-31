import { namesFor } from "@whox-that/core/characters";
import { createGame, type PlayerAction, type Side } from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";
import { CAST } from "@whox-that/core/rival/testing";
import { describe, expect, it } from "vitest";
import { apply, type Match, showAction } from "./match";
import { messagesFor, summaryOf, viewOf } from "./sides";

const NOW = 0;
const [first, second, third] = CAST.map(({ id }) => id) as [string, string, string];

/** Two people who have chosen the first card and the second one. "player" starts. */
function started(): Match {
  const setup = { characters: CAST.map(({ id }) => id), names: namesFor(CAST), mode: "human" } as const;
  let match: Match = { id: "g", characters: CAST, state: createGame(setup, () => 0), messages: [] };
  match = apply(match, "player", { type: "choose", character: first }, NOW);
  match = apply(match, "rival", { type: "choose", character: second }, NOW);
  return apply(match, "player", { type: "start" }, NOW);
}

const play = (match: Match, ...steps: [Side, PlayerAction][]) =>
  steps.reduce((now, [side, action]) => apply(showAction(now, side, action), side, action, NOW), match);

const text = (id: string, role: Side, said: string) => ({ id, role, text: said, status: "sent" });

describe("the chat of two people", () => {
  it("has what each one said, on their own side", () => {
    const { messages } = play(
      started(),
      ["player", { type: "ask", text: "Bald?" }],
      ["rival", { type: "askToClarify" }],
      ["player", { type: "ask", text: "No hair?" }],
      ["rival", { type: "answer", text: "Who knows" }],
      ["player", { type: "requestBetter", text: "Look again" }],
      ["rival", { type: "dontKnow" }],
    );

    expect(messages.filter(({ role }) => role !== "system")).toEqual([
      text("m2", "player", "Bald?"),
      { id: "m3", role: "rival", key: "chat.askToClarify", params: {} },
      text("m4", "player", "No hair?"),
      text("m5", "rival", "Who knows"),
      text("m6", "player", "Look again"),
      { id: "m7", role: "rival", key: "chat.dontKnow", params: {} },
    ]);
  });

  it("throws for a step that the rules refuse, and the game stays as it was", () => {
    const match = started();
    const before = structuredClone(match);

    expect(() => apply(match, "rival", { type: "ask", text: "Bald?" }, NOW)).toThrow("Rejected: not_your_turn");

    expect(match).toEqual(before);
  });
});

describe("each person", () => {
  it.each<[string, ChatMessage, ChatMessage]>([
    [
      "a text",
      { id: "m1", role: "player", text: "Bald?", status: "may_be_offensive" },
      { id: "m1", role: "rival", text: "Bald?", status: "may_be_offensive" },
    ],
    [
      "a button",
      { id: "m1", role: "rival", key: "chat.dontKnow", params: {} },
      { id: "m1", role: "player", key: "chat.dontKnow", params: {} },
    ],
    [
      "a new turn",
      { id: "m1", role: "system", key: "event.turnStarted", params: { side: "player", turnNumber: 3 } },
      { id: "m1", role: "system", key: "event.turnStarted", params: { side: "rival", turnNumber: 3 } },
    ],
    [
      "a guess",
      { id: "m1", role: "system", key: "event.guessed", params: { side: "rival", character: "Mira", correct: true } },
      { id: "m1", role: "system", key: "event.guessed", params: { side: "player", character: "Mira", correct: true } },
    ],
    [
      "a victory",
      { id: "m1", role: "system", key: "event.ended", params: { winner: "rival", reason: "claimed" } },
      { id: "m1", role: "system", key: "event.ended", params: { winner: "player", reason: "claimed" } },
    ],
    [
      "an end without a winner",
      { id: "m1", role: "system", key: "event.ended", params: { winner: "none", reason: "reported" } },
      { id: "m1", role: "system", key: "event.ended", params: { winner: "none", reason: "reported" } },
    ],
  ])("is the player in the chat, with %s", (_what, message, turned) => {
    expect(messagesFor({ messages: [message] }, "player")).toEqual([message]);
    expect(messagesFor({ messages: [message] }, "rival")).toEqual([turned]);
  });

  it("is the player in the view, without the character of the other one, and in the summary", () => {
    const match = started();
    expect(viewOf(match.state, "player")).toMatchObject({ side: "player", turn: "player", own: { secret: first } });
    expect(viewOf(match.state, "rival")).toMatchObject({ side: "player", turn: "rival", own: { secret: second } });
    for (const side of ["player", "rival"] as const) {
      expect(viewOf(match.state, side).other.secret).toBeNull();
      expect(summaryOf(match.state, side)).toBeNull();
    }

    const { state } = play(
      match,
      ["player", { type: "guess", character: third }],
      ["rival", { type: "guess", character: first }],
    );

    const result = { reason: "correct_guess" };
    expect(summaryOf(state, "player")).toMatchObject({
      result: { ...result, winner: "rival" },
      secrets: { player: first, rival: second },
    });
    expect(summaryOf(state, "rival")).toMatchObject({
      result: { ...result, winner: "player" },
      secrets: { player: second, rival: first },
    });
  });
});
