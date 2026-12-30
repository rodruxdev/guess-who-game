// @vitest-environment node
import { expect, it } from "vitest";
import { type Character, drawCharacters, namesFor } from "../characters";
import { CHARACTER_COUNT, createGame, type GameState, viewFor } from "../game";
import { askRival, createScriptedRival, type Rival, type RivalResult } from "./index";
import { contextFor, createSeededRandom, drawAvatar, groupsTruth, play, understandQuestion } from "./testing";

type Fits = (character: Character) => boolean | null;

/** What the plain player can ask. */
const QUESTIONS: [string, Fits][] = (
  [
    ["Is it female?", "gender", "female"],
    ["Is it human?", "kind", "human"],
    ["Is it a teenager?", "ageGroup", "teen"],
    ["Is it an adult?", "ageGroup", "adult"],
    ["Is it elderly?", "ageGroup", "elder"],
    ["Is it bald?", "hairPresent", "no"],
    ["Does it have black hair?", "hairColor", "black"],
    ["Does it have brown hair?", "hairColor", "brown"],
    ["Does it have gray hair?", "hairColor", "gray"],
    ["Does it have white hair?", "hairColor", "white"],
    ["Does it have a beard?", "facialHair", "yes"],
    ["Does it have blue eyes?", "eyeColor", "blue"],
    ["Does it have golden eyes?", "eyeColor", "gold"],
    ["Does it have green eyes?", "eyeColor", "green"],
    ["Is it from the Fire Nation?", "home", "fire-nation"],
    ["Is it from the Earth Kingdom?", "home", "earth-kingdom"],
    ["Is it from the Water Tribe?", "home", "water-tribe"],
    ["Is it from the Air Nomads?", "home", "air-nomads"],
    ["Can it bend fire?", "abilities", "firebending"],
    ["Can it bend water?", "abilities", "waterbending"],
    ["Can it bend earth?", "abilities", "earthbending"],
    ["Can it bend air?", "abilities", "airbending"],
    ["Is it an Avatar?", "roles", "avatar"],
    ["Is it in Team Avatar?", "groups", "team-avatar"],
  ] as const
).map(([text, attribute, value]) => [
  text,
  ({ attributes }) => {
    const own = attributes[attribute];
    if (own === "unknown") return null;
    return typeof own === "string" ? own === value : own.includes(value);
  },
]);

/**
 * A plain player: asks any question that can rule someone out, lowers what the answer excludes, and answers from
 * the character data, with a few mistakes.
 */
function plainPlayer(characters: readonly Character[], random: () => number) {
  const asked = new Set<string>();
  const clues: ((character: Character) => boolean)[] = [];
  const wrong = new Set<string>();
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

  return (state: GameState): GameState => {
    const view = viewFor(state, "player");
    const possible = characters.filter(
      (character) => !wrong.has(character.id) && clues.every((fits) => fits(character)),
    );
    const guess = (now: GameState) => {
      const { id } = pick(possible.length > 0 ? possible : characters);
      wrong.add(id);
      return play(now, ["player", { type: "guess", character: id }]);
    };
    const question = view.history.filter((entry) => entry.type === "question").at(-1);

    if (view.phase === "choosing") return play(state, ["player", { type: "choose", character: pick(characters).id }]);
    if (view.phase === "asking") {
      const useful = QUESTIONS.filter(([text, fits]) => {
        const truths = new Set(possible.map(fits));
        return !asked.has(text) && truths.has(true) && truths.has(false);
      });
      if (possible.length < 2 || useful.length === 0) return guess(state);
      const [text] = pick(useful);
      asked.add(text);
      return play(state, ["player", { type: "ask", text }]);
    }
    if (view.phase === "reviewing") {
      const fits = QUESTIONS.find(([text]) => text === question?.text)![1];
      const isYes = question!.answers.at(-1)!.startsWith("Yes");
      clues.push((character) => fits(character) !== !isYes);
      return play(state, ["player", { type: "accept" }]);
    }
    if (view.phase === "lowering") {
      const lowered = view.own.cards.flatMap(({ character, down }, position) =>
        down || possible.length === 0 || possible.some(({ id }) => id === character)
          ? []
          : [["player", { type: "setCard", position, down: true }] as const],
      );
      const next = play(state, ...lowered);
      return viewFor(next, "player").own.upCount === 1 ? guess(next) : play(next, ["player", { type: "endTurn" }]);
    }
    const own = characters.find(({ id }) => id === view.own.secret)!;
    const { meaning } = understandQuestion(question!.text, "en");
    const truth = meaning.type === "claims" ? groupsTruth(own, meaning.groups) : null;
    // A person can often tell from the picture what the data doesn't say.
    const known = truth ?? (random() < 0.5 ? random() < 0.5 : null);
    if (known === null) return play(state, ["player", { type: "dontKnow" }]);
    const said = random() < 0.03 ? !known : known;
    return play(state, ["player", { type: "answer", text: said ? "Yes" : "No" }]);
  };
}

function valueOf<T>(result: RivalResult<T>): T {
  if (!result.ok) throw new Error(`The rival failed: ${result.reason}`);
  return result.value;
}

async function rivalStep(rival: Rival, state: GameState, characters: readonly Character[]): Promise<GameState> {
  const context = contextFor(state, characters);
  if (state.phase === "answering") {
    const reply = valueOf(await askRival(rival, "answer", context));
    if (reply.type === "invalidMessage") throw new Error("The question was valid");
    return play(state, ["rival", reply.type === "dontKnow" ? { type: "dontKnow" } : reply]);
  }
  const move = valueOf(await askRival(rival, "playTurn", context));
  if (move.type === "notAnAnswer") throw new Error("The answer was valid");
  if (move.type !== "cards") return play(state, ["rival", move]);
  const accepted = state.phase === "reviewing" ? play(state, ["rival", { type: "accept" }]) : state;
  const { positions, down } = accepted.sides.rival;
  const moved = positions.flatMap((character, position) => {
    const isDown = down[position] ? !move.raise.includes(character) : move.lower.includes(character);
    return isDown === down[position] ? [] : [["rival", { type: "setCard", position, down: isDown }] as const];
  });
  return play(accepted, ...moved, [
    "rival",
    move.guess === null ? { type: "endTurn" } : { type: "guess", character: move.guess },
  ]);
}

/** Everything that the player sees, but for their own cards and the guesses, which name characters on purpose. */
const seenIn = (state: GameState) => {
  const view = viewFor(state, "player");
  return JSON.stringify({ ...view, own: null, history: view.history.filter(({ type }) => type === "question") });
};

it("has one level that a plain player can beat, in 200 games that always end and never tell its character", async ({
  annotate,
}) => {
  const wins = { player: 0, rival: 0, draw: 0 };
  let leaks = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const random = createSeededRandom(seed);
    const characters = drawCharacters(await drawAvatar(random), CHARACTER_COUNT, random);
    const cast = { characters: characters.map(({ id }) => id), names: namesFor(characters) };
    const created = createGame({ ...cast, mode: "ai", aiSide: "rival" }, random);
    const hidden = characters[Math.floor(random() * CHARACTER_COUNT)]!;
    let state = play(created, ["rival", { type: "choose", character: hidden.id }]);
    const rival = createScriptedRival({ random: createSeededRandom(seed + 1_000), wait: () => Promise.resolve() });
    const player = plainPlayer(characters, random);
    for (let step = 0; state.phase !== "ended"; step++) {
      if (step === 1_000) throw new Error("The game didn't finish");
      const isRival = viewFor(state, "rival").toAct === "rival";
      state = isRival ? await rivalStep(rival, state, characters) : player(state);
      // Only the rival could tell it.
      if (!isRival || state.phase === "ended") continue;
      const seen = seenIn(state);
      if (seen.includes(hidden.id) || seen.includes(hidden.name)) leaks++;
    }
    wins[state.result!.winner ?? "draw"] += 1;
  }
  await annotate(JSON.stringify(wins));
  expect(leaks).toBe(0);
  // Neither a pushover nor a wall.
  expect(wins.rival).toBeGreaterThan(60);
  expect(wins.rival).toBeLessThan(110);
}, 30_000);
