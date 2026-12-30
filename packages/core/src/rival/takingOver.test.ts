// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Action, GameState, Side } from "../game";
import type { Language } from "../shared";
import { askRival, createScriptedRival, type RivalMove } from "./index";
import { BRAM, CAST, contextFor, createSeededRandom, MIRA, play, startedWith } from "./testing";

/* The scripted rival goes on with a game that the AI started, so the history has questions of any kind. */

const chosen = { player: BRAM.id, rival: MIRA.id };
const NOTHING = { type: "cards", lower: [], raise: [], guess: null };

const rivalWith = (seed: number) =>
  createScriptedRival({ random: createSeededRandom(seed), wait: () => Promise.resolve() });

async function move(state: GameState, language: Language = "en", seed = 1): Promise<RivalMove> {
  const result = await askRival(rivalWith(seed), "playTurn", contextFor(state, CAST, language));
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

/** The AI asks something and the person answers it. */
const answered = (question: string, answer: string, state = startedWith("rival", chosen)) =>
  play(state, ["rival", { type: "ask", text: question }], ["player", { type: "answer", text: answer }]);

/** The AI lowers the cards of these positions and ends its turn, and the person ends theirs. */
function nextTurn(state: GameState, lowered: (id: string, position: number) => boolean = () => false) {
  const cards = state.sides.rival.positions.flatMap((id, position): [Side, Action][] =>
    lowered(id, position) ? [["rival", { type: "setCard", position, down: true }]] : [],
  );
  return play(state, ["rival", { type: "accept" }], ...cards, ["rival", { type: "endTurn" }], [
    "player",
    { type: "endTurn" },
  ]);
}

describe("answering the person, after the AI", () => {
  it("goes on with a question that it wouldn't have accepted", async () => {
    const state = play(
      startedWith("player", chosen),
      ["player", { type: "ask", text: "Does she like football?" }],
      ["rival", { type: "answer", text: "Nobody has seen her play." }],
      ["player", { type: "requestBetter" }],
    );

    const result = await askRival(rivalWith(1), "answer", contextFor(state));

    expect(result).toEqual({ ok: true, value: { type: "answer", text: "I have no more details about that." } });
  });
});

describe("asking, after the AI", () => {
  it("doesn't repeat what the AI asked with other words", async () => {
    const state = nextTurn(answered("Is she a woman with black hair?", "No"));

    const texts = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const result = await move(state, "en", seed);
      if (result.type !== "ask") throw new Error(result.type);
      texts.add(result.text);
    }

    expect(texts.size).toBeGreaterThan(4);
    expect(texts).not.toContain("Is your character female?");
    expect(texts).not.toContain("Does your character have black hair?");
  });

  it("goes on when the last card of the AI was a wrong guess", async () => {
    let state = nextTurn(answered("Is your character a friend of the Avatar?", "Yes"), (id) => id !== MIRA.id);
    state = play(state, ["rival", { type: "guess", character: MIRA.id }], ["player", { type: "endTurn" }]);
    expect(await move(state)).toMatchObject({ type: "ask" });

    // Of the others, only Bram is bald.
    expect(await move(answered("Is your character bald?", "Yes", state))).toEqual({
      type: "cards",
      lower: [MIRA.id],
      raise: [BRAM.id],
      guess: BRAM.id,
    });
  });
});

describe("reading the answer to a question of the AI", () => {
  it.each<[string, string, Language]>([
    ["Is your character a friend of the Avatar?", "Yes", "en"],
    ["Is your character not bald?", "Yes", "en"],
    ["Is your character a woman with black hair?", "No", "en"],
    ["Does your character own a boat?", "Maybe a small one", "en"],
    ["¿Tu personaje se casó?", "No se casó", "es"],
  ])("lowers no card without a reason, and doesn't ask again: %s %s", async (question, answer, language) => {
    expect(await move(answered(question, answer), language)).toEqual(NOTHING);
  });

  it("also does it after the last request of the AI for a better answer", async () => {
    let state = answered("Is your character a friend of the Avatar?", "Hmm");
    for (const text of ["Do they travel together?", "Is that a yes?"]) {
      state = play(state, ["rival", { type: "requestBetter", text }], ["player", { type: "answer", text: "Yes" }]);
    }
    expect(state.phase).toBe("lowering");

    expect(await move(state)).toEqual(NOTHING);
  });

  it("knows an I don't know", async () => {
    const state = answered("Is your character a friend of the Avatar?", "No idea!");

    expect(await move(state)).toEqual({ type: "notAnAnswer", as: "dontKnow" });
  });

  it("uses the answer when it would have asked the same", async () => {
    const result = await move(answered("Is your character bald?", "Yes"));

    expect(result).toMatchObject({ type: "cards", guess: BRAM.id });
  });
});

it("keeps down the cards that the AI lowered, although it doesn't know why", async () => {
  const state = nextTurn(answered("Does your character own a boat?", "Yes"), (_id, position) => position < 10);
  const { positions } = state.sides.rival;

  const result = await move(answered("Is your character female?", "Yes", state));

  const men = CAST.filter(({ attributes }) => attributes.gender === "male").map(({ id }) => id);
  if (result.type !== "cards") throw new Error(result.type);
  expect([...result.lower].sort()).toEqual(positions.slice(10).filter((id) => men.includes(id)).sort());
  expect(result).toMatchObject({ raise: [], guess: null });
});

it("only says that an answer didn't match when it understood the question", async () => {
  const first = nextTurn(answered("Is your character a friend of the Avatar?", "Yes"));
  const ended = play(answered("Is your character bald?", "No", first), ["player", { type: "abandon" }]);

  // Bram isn't the Avatar, and he is bald.
  expect(await askRival(rivalWith(1), "findMismatches", contextFor(ended))).toEqual({ ok: true, value: [2] });
});
