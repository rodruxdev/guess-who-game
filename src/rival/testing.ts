import { type Character, createAvatarAdapter, drawCharacters, namesFor } from "../characters";
import {
  type Action,
  applyAction,
  CHARACTER_COUNT,
  createGame,
  type GameState,
  type GameView,
  type Side,
  viewFor,
} from "../game";
import type { Language } from "../shared";
import type { RivalContext } from "./index";

export { createSeededRandom } from "../characters/testing/seededRandom";
/** For players in tests that read questions like the scripted rival. */
export { groupsTruth } from "./facts";
export { understandQuestion } from "./understand";

type Attributes = Character["attributes"];

const UNKNOWN: Attributes = {
  kind: "human",
  gender: "unknown",
  ageGroup: "unknown",
  hairPresent: "unknown",
  hairColor: "unknown",
  facialHair: "unknown",
  eyeColor: "unknown",
  home: "unknown",
  groups: "unknown",
  abilities: "unknown",
  roles: "unknown",
  traits: "unknown",
};

const make = (name: string, attributes: Partial<Attributes>): Character => ({
  id: `c-${name.toLowerCase().replaceAll(" ", "-")}`,
  name,
  pictureUrl: null,
  attributes: { ...UNKNOWN, ...attributes },
});

/** Well documented. */
export const MIRA = make("Mira Vale", {
  gender: "female",
  ageGroup: "teen",
  hairPresent: "yes",
  hairColor: "brown",
  facialHair: "no",
  eyeColor: "blue",
  home: "water-tribe",
  groups: ["southern-water-tribe", "team-avatar"],
  abilities: ["waterbending", "healing"],
  roles: ["healer", "teacher"],
  traits: ["necklace", "long-hair"],
});

/** Mostly unknown. */
export const BRAM = make("Bram Oldfield", {
  gender: "male",
  ageGroup: "elder",
  hairPresent: "no",
  hairColor: "none",
  facialHair: "yes",
  roles: ["royal"],
});

/** 24 made-up characters with varied data. */
export const CAST: readonly Character[] = [
  MIRA,
  BRAM,
  ...Array.from({ length: 22 }, (_, i) =>
    make(`Extra${String.fromCharCode(65 + i)}`, {
      gender: i % 2 === 0 ? "female" : "male",
      ageGroup: (["child", "teen", "adult", "elder"] as const)[i % 4],
      hairPresent: "yes",
      hairColor: (["black", "brown", "gray"] as const)[i % 3],
      facialHair: i % 4 === 3 ? "yes" : "no",
      eyeColor: (["green", "gold", "brown", "gray", "blue"] as const)[i % 5],
      home: ["fire-nation", "earth-kingdom", "air-nomads"][Math.floor(i / 3) % 3],
      groups: [],
      abilities: i % 5 === 0 ? ["firebending"] : i % 5 === 1 ? ["earthbending"] : [],
      roles: i % 7 === 0 ? ["royal"] : [],
      traits: [],
    }),
  ),
];

export async function drawAvatar(random: () => number): Promise<Character[]> {
  const { characters } = await createAvatarAdapter().loadSet();
  return drawCharacters(characters, CHARACTER_COUNT, random);
}

export function play(state: GameState, ...moves: readonly (readonly [Side, Action])[]): GameState {
  return moves.reduce((current, [side, action]) => {
    const result = applyAction(current, side, action, { now: 0 });
    if (!result.ok) throw new Error(`${side} ${action.type}: ${result.rejection.code}`);
    return result.state;
  }, state);
}

/** A started game where the given side has the first turn. */
export function startedWith(
  first: Side,
  chosen: Record<Side, string>,
  characters: readonly Character[] = CAST,
): GameState {
  let draws = 0;
  const random = () => (draws++ === 0 ? (first === "player" ? 0 : 0.9) : 0.3);
  const setup = { characters: characters.map(({ id }) => id), names: namesFor(characters) };
  return play(
    createGame({ ...setup, mode: "ai" }, random),
    ["player", { type: "choose", character: chosen.player }],
    ["rival", { type: "choose", character: chosen.rival }],
  );
}

export const contextFor = (
  view: GameState | GameView,
  characters: readonly Character[] = CAST,
  language: Language = "en",
  signal: AbortSignal = new AbortController().signal,
): RivalContext => ({
  view: "sides" in view ? viewFor(view, "rival") : view,
  characters,
  language,
  signal,
});
