// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { GameState } from "../game";
import { type Language, questionAbout } from "../shared";
import {
  askRival,
  createScriptedRival,
  type Rival,
  type RivalMove,
} from "./index";
import { BRAM, CAST, contextFor, createSeededRandom, MIRA, play, startedWith } from "./testing";
import { understandAnswer, understandQuestion } from "./understand";
import { ALL_CONCEPTS, type Concept } from "./vocabulary";

const now = () => Promise.resolve();
const chosen = { player: MIRA.id, rival: BRAM.id };

async function move(state: GameState, language: Language = "en", seed = 1): Promise<RivalMove> {
  const rival = createScriptedRival({ random: createSeededRandom(seed), wait: now });
  const result = await askRival(rival, "playTurn", contextFor(state, CAST, language));
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

const conceptOf = (attribute: string, value: string): Concept =>
  ALL_CONCEPTS.find(({ any }) => any.length === 1 && any[0]?.join() === `${attribute},${value}`)!;

/** The rival asks something and the player answers it. */
const answered = (question: string, answer: string, state = startedWith("rival", chosen)) =>
  play(
    state,
    ["rival", { type: "ask", text: question }],
    ["player", { type: "answer", text: answer }],
  );

const idsWhere = (test: (character: (typeof CAST)[number]) => boolean) =>
  CAST.filter(test).map(({ id }) => id).sort();

describe("asking", () => {
  it.each(["es", "pt", "en"] as const)("understands its own questions in %s", (language) => {
    const asked = ALL_CONCEPTS.filter(({ ask }) => ask);
    expect(asked.length).toBeGreaterThan(40);
    for (const concept of asked) {
      const text = questionAbout(concept.say, language);
      const { language: detected, meaning } = understandQuestion(text, language);
      expect({ text, detected, meaning }).toEqual({
        text,
        detected: language,
        meaning: { type: "claims", groups: [[{ concept, negated: false }]] },
      });
    }
  });

  it("asks something that splits the cards, not always the same", async () => {
    const texts = new Set<string>();
    for (let seed = 0; seed < 20; seed++) {
      const result = await move(startedWith("rival", chosen), "en", seed);
      if (result.type !== "ask") throw new Error(result.type);
      texts.add(result.text);
    }
    expect(texts.size).toBeGreaterThan(4);
  });

  it("asks in the player's language", async () => {
    expect(await move(startedWith("rival", chosen), "es")).toMatchObject({
      type: "ask",
      text: expect.stringMatching(/^¿Tu personaje .+\?$/) as string,
    });
    expect(await move(startedWith("rival", chosen), "pt")).toMatchObject({
      text: expect.stringMatching(/^Seu personagem .+\?$/) as string,
    });
  });
});

type Reading = ReturnType<typeof understandAnswer>;
const ANSWERS: [Language, string, Reading][] = [
  ["es", "Sí", "yes"],
  ["es", "si, claro", "yes"],
  ["es", "Claro que no", "no"],
  ["es", "No, es hombre", "no"],
  ["es", "Más o menos", "partly"],
  ["es", "No sé", "dontKnow"],
  ["es", "No lo sé", "dontKnow"],
  ["es", "Es una mujer", "yes"],
  ["es", "Es un hombre", "no"],
  ["pt", "Sim", "yes"],
  ["pt", "Isso", "yes"],
  ["pt", "Não", "no"],
  ["pt", "nao, é homem", "no"],
  ["pt", "Em parte", "partly"],
  ["pt", "Não sei", "dontKnow"],
  ["pt", "É mulher", "yes"],
  ["en", "Yep!", "yes"],
  ["en", "y", "yes"],
  ["en", "She is", "yes"],
  ["en", "Nope", "no"],
  ["en", "Of course not", "no"],
  ["en", "She's a woman", "yes"],
  ["en", "It's a man", "no"],
  ["en", "Sort of", "partly"],
  ["en", "I don't know", "dontKnow"],
  ["en", "no idea", "dontKnow"],
  ["en", "👍", "yes"],
  ["en", "👎", "no"],
  ["en", "banana", "unclear"],
  ["es", "quizás mañana", "unclear"],
  ["en", "you idiot", "invalid"],
];

/** Each one has an expression that says something else in another sentence, or the same as "I don't know" does. */
const ALMOST_THE_SAME: [Language, string, Reading][] = [
  ["es", "No, no se parece", "no"],
  ["es", "No se parece", "no"],
  ["es", "No se dedica a eso", "no"],
  ["es", "no se", "dontKnow"],
  ["es", "No, no sé", "dontKnow"],
  // Written with the accent apart, as some keyboards do.
  ["es", "No se\u0301 exactamente", "dontKnow"],
  ["es", "No se, parece hombre", "dontKnow"],
  ["es", "no se si es mujer", "dontKnow"],
  ["es", "no lo se bien", "dontKnow"],
  ["es", "No se sabe", "dontKnow"],
  ["es", "No tiene ni idea de pelear", "no"],
  ["es", "No tengo ni idea", "dontKnow"],
  ["es", "No, es alguien quien sabe pelear", "no"],
  ["es", "Pues quién sabe", "dontKnow"],
  ["pt", "Não se parece", "no"],
  ["pt", "Não se sabe", "dontKnow"],
  ["pt", "Não, não sei", "dontKnow"],
  ["pt", "Quem sabe", "dontKnow"],
  ["en", "They don't know how to fight", "no"],
  ["en", "They don't", "no"],
  ["en", "No, I don't know", "dontKnow"],
  ["en", "She has no idea how to fight", "no"],
  ["en", "I have no idea", "dontKnow"],
  ["en", "Yes, somebody who knows a lot", "yes"],
  ["en", "Who knows, maybe", "dontKnow"],
  ["es", "Sin duda", "yes"],
  ["es", "No hay duda", "yes"],
  ["es", "Sin duda es hombre", "no"],
  ["es", "No, sin duda", "no"],
  ["pt", "Sem dúvida nenhuma", "yes"],
  ["pt", "Não há dúvida", "yes"],
  ["en", "No doubt about it", "yes"],
  ["en", "I have no doubt", "yes"],
  ["es", "Si no me equivoco, no", "no"],
  ["es", "Si mal no recuerdo, sí", "yes"],
  ["es", "No recuerdo", "dontKnow"],
  ["pt", "Se não me engano, sim", "yes"],
  ["en", "If I'm not mistaken, she is", "yes"],
];

describe("reading the player's answer", () => {
  it.each([...ANSWERS, ...ALMOST_THE_SAME])("%s: %s is %s", (language, text, expected) => {
    expect(understandAnswer(text, conceptOf("gender", "female"), language)).toBe(expected);
  });

  it("lowers the cards the answer rules out", async () => {
    const result = await move(answered("Is your character female?", "Yes"));
    if (result.type !== "cards") throw new Error(result.type);
    expect([...result.lower].sort()).toEqual(
      idsWhere(({ attributes }) => attributes.gender === "male"),
    );
    expect(result).toMatchObject({ raise: [], guess: null });
  });

  it("keeps a card whose attribute is unknown", async () => {
    const result = await move(answered("Is your character from the Fire Nation?", "Yes"));
    if (result.type !== "cards") throw new Error(result.type);
    // Bram's home is unknown.
    expect(result.lower).not.toContain(BRAM.id);
    expect(result.lower).toContain(MIRA.id);
  });

  it("rules nobody out after a partly", async () => {
    const result = await move(answered("Is your character female?", "Sort of"));
    expect(result).toEqual({ type: "cards", lower: [], raise: [], guess: null });
  });

  it("reports an I don't know and an insult as such", async () => {
    const question = "Is your character female?";
    const unknown = await move(answered(question, "no idea"));
    expect(unknown).toEqual({ type: "notAnAnswer", as: "dontKnow" });
    const insult = await move(answered(question, "you idiot"));
    expect(insult).toEqual({ type: "notAnAnswer", as: "invalidMessage" });
  });

  it("asks twice for a clearer answer, then moves on without ruling anyone out", async () => {
    let state = answered("Is your character female?", "banana");
    const texts: string[] = [];
    for (let i = 0; i < 2; i++) {
      const result = await move(state);
      if (result.type !== "requestBetter") throw new Error(result.type);
      texts.push(result.text);
      state = play(state, ["rival", result], ["player", { type: "answer", text: "banana" }]);
    }
    expect(new Set(texts).size).toBe(2);
    expect(await move(state)).toEqual({ type: "cards", lower: [], raise: [], guess: null });
  });
});

describe("closing in", () => {
  it("guesses when a single card is left", async () => {
    const result = await move(answered("Is your character from the Water Tribe?", "Yes", oneLeft()));
    expect(result).toMatchObject({ type: "cards", guess: MIRA.id });
  });

  /** Bram's home is unknown, so a first answer has to rule him out. */
  function oneLeft(): GameState {
    let state = answered("Is your character female?", "Yes");
    state = play(state, ["rival", { type: "accept" }], ["rival", { type: "endTurn" }]);
    return playerTurn(state);
  }

  const playerTurn = (state: GameState) =>
    play(
      state,
      ["player", { type: "ask", text: "Is it a woman?" }],
      ["rival", { type: "answer", text: "No" }],
      ["player", { type: "accept" }],
      ["player", { type: "endTurn" }],
    );

  it("raises the best fits when the answers rule everyone out", async () => {
    // Nobody is a woman from the Water Tribe with green eyes.
    let state = oneLeft();
    state = answered("Is your character from the Water Tribe?", "Yes", state);
    const cards = await move(state);
    if (cards.type !== "cards") throw new Error(cards.type);
    state = play(
      state,
      ["rival", { type: "accept" }],
      ...state.sides.rival.positions.flatMap((id, position) =>
        cards.lower.includes(id)
          ? [["rival", { type: "setCard", position, down: true }] as const]
          : [],
      ),
      ["rival", { type: "endTurn" }],
    );
    state = answered("Does your character have green eyes?", "Yes", playerTurn(state));
    const result = await move(state);
    if (result.type !== "cards") throw new Error(result.type);
    expect(result.raise.length).toBeGreaterThan(0);
    expect(result.guess).toBeNull();
    // Each misses one answer: the women with green eyes, the home; Bram, whose eyes and home are
    // unknown, the gender. Mira misses only the eyes and is still up.
    expect([...result.raise].sort()).toEqual(
      idsWhere(
        ({ id, attributes }) =>
          id === BRAM.id || (attributes.gender === "female" && attributes.eyeColor === "green"),
      ),
    );
  });

  it("never repeats a wrong guess", async () => {
    let state = play(startedWith("rival", chosen), ["rival", { type: "guess", character: BRAM.id }]);
    state = answered("Is your character bald?", "Yes", playerTurn(state));
    const result = await move(state);
    expect(result).toMatchObject({ type: "cards" });
    if (result.type === "cards") expect(result.lower).toContain(BRAM.id);
  });
});

describe("answers that didn't match the player's character", () => {
  it("are reported only after the end", async () => {
    const rival = createScriptedRival({ wait: now });
    const state = play(answered("Is your character female?", "No"), ["rival", { type: "accept" }]);
    const before = await askRival(rival, "findMismatches", contextFor(state));
    expect(before).toEqual({ ok: true, value: [] });
    const ended = play(state, ["player", { type: "abandon" }]);
    const after = await askRival(rival, "findMismatches", contextFor(ended));
    expect(after).toEqual({ ok: true, value: [1] });
  });
});

describe("askRival", () => {
  const state = startedWith("rival", chosen);
  const broken = (playTurn: Rival["playTurn"]): Rival => ({
    ...createScriptedRival({ wait: now }),
    playTurn,
  });
  const unavailable = (cause: string) => ({
    ok: false,
    reason: "rival_unavailable",
    cause,
    canRetry: true,
  });

  it.each<[string, unknown, string]>([
    ["nothing", undefined, "rival_malformed"],
    ["an unknown move", { type: "dance" }, "rival_malformed"],
    ["an extra field", { type: "ask", text: "Bald?", note: "it's Mira" }, "rival_malformed"],
    ["an empty question", { type: "ask", text: " " }, "rival_malformed"],
    ["a guess at nobody", { type: "guess", character: "nobody" }, "rival_broke_rule"],
    ["cards while asking", { type: "cards", lower: [], raise: [], guess: null }, "rival_broke_rule"],
  ])("refuses %s", async (_, value, cause) => {
    const rival = broken(() => Promise.resolve(value));
    expect(await askRival(rival, "playTurn", contextFor(state))).toEqual(unavailable(cause));
  });

  it.each<[string, object]>([
    ["a card that isn't in the game", { lower: ["nobody"], raise: [], guess: null }],
    ["a card moved both ways", { lower: [MIRA.id], raise: [MIRA.id], guess: null }],
    ["every card lowered", { lower: CAST.map(({ id }) => id), raise: [], guess: null }],
    ["a guess with several cards up", { lower: [], raise: [], guess: MIRA.id }],
  ])("refuses %s", async (_, cards) => {
    const rival = broken(() => Promise.resolve({ type: "cards", ...cards }));
    const context = contextFor(answered("Is your character bald?", "No"));
    expect(await askRival(rival, "playTurn", context)).toEqual(unavailable("rival_broke_rule"));
  });

  it("turns errors into a retry without their text", async () => {
    const log = vi.spyOn(console, "error");
    for (const fail of [
      () => Promise.reject(new Error(`500 ${BRAM.id}`)),
      () => {
        throw new Error(BRAM.name);
      },
    ]) {
      const result = await askRival(broken(fail), "playTurn", contextFor(state));
      expect(result).toEqual(unavailable("rival_threw"));
    }
    expect(log).not.toHaveBeenCalled();
  });

  it("stops waiting when aborted, even if the rival ignores the signal", async () => {
    const controller = new AbortController();
    const context = contextFor(state, CAST, "en", controller.signal);
    const result = askRival(broken(() => new Promise(() => {})), "playTurn", context);
    controller.abort();
    expect(await result).toEqual({ ok: false, reason: "aborted", canRetry: false });
  });

  it("thinks for an injected time, with a signal that follows the caller's", async () => {
    const wait = vi.fn<(ms: number, signal: AbortSignal) => Promise<void>>(
      () => new Promise(() => {}),
    );
    const controller = new AbortController();
    const context = contextFor(state, CAST, "en", controller.signal);
    const result = askRival(createScriptedRival({ random: () => 0, wait }), "playTurn", context);
    expect(wait).toHaveBeenCalledExactlyOnceWith(700, expect.any(AbortSignal));
    const signal = wait.mock.calls[0]![1];
    expect(signal.aborted).toBe(false);
    controller.abort();
    expect(signal.aborted).toBe(true);
    expect(await result).toMatchObject({ reason: "aborted" });
  });
});
