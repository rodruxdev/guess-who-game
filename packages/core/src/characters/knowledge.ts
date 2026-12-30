import { QUESTIONS, type ReadyQuestion } from "../shared";
import type { Character, CharacterAttributes } from "./character";

export type Attribute = keyof CharacterAttributes;
export type Fact = readonly [attribute: Attribute, value: string];

/** null means the data doesn't say, which is never treated as a no. */
export type Truth = boolean | null;

/**
 * Traits lists hold "a few things" from the picture, so most of them prove
 * nothing when missing. These are so visible that a reviewer would list them.
 */
const NOTICEABLE = new Set([
  "scar-on-face",
  "arrow-tattoos",
  "forehead-tattoo",
  "tattoo",
  "face-paint",
  "glasses",
  "wheelchair",
  "metal-arm",
  "metal-leg",
  "long-beard",
  "helmet",
  "headdress",
  "wide-hat",
]);
const NOT_HUMAN = new Set(["wings", "feathers", "fur", "horns", "six-legs", "many-legs", "changing-face"]);
const NEEDS_HAIR = /hair|ponytail|topknot|braid/;
const OPPOSITES: Record<string, string> = { "long-hair": "short-hair", "short-hair": "long-hair" };

/** The known values of an attribute; null when it is unknown. */
export function valuesOf(
  attributes: CharacterAttributes,
  attribute: Attribute,
): readonly string[] | null {
  const value = attributes[attribute];
  if (value === "unknown") return null;
  return Array.isArray(value) ? value : [value];
}

function factTruth({ attributes }: Character, [attribute, value]: Fact): Truth {
  const values = valuesOf(attributes, attribute);
  if (values?.includes(value)) return true;
  if (attribute !== "traits") return values === null ? null : false;
  if (NOT_HUMAN.has(value) && attributes.kind === "human") return false;
  if (NEEDS_HAIR.test(value) && attributes.hairPresent === "no") return false;
  if (value === "long-beard" && attributes.facialHair === "no") return false;
  if (values === null) return null;
  if (OPPOSITES[value] && values.includes(OPPOSITES[value])) return false;
  return NOTICEABLE.has(value) ? false : null;
}

export const anyOf = (truths: readonly Truth[]): Truth =>
  truths.includes(true) ? true : truths.includes(null) ? null : false;

/** Such as "roles:royal+roles:ruler". */
export const factsOf = (code: string): readonly Fact[] =>
  code.split("+").map((fact) => fact.split(":") as [Attribute, string]);

/** True for a character when any of the facts is. */
export const conceptTruth = (character: Character, { any }: { readonly any: readonly Fact[] }): Truth =>
  anyOf(any.map((fact) => factTruth(character, fact)));

/** The ready-made questions that are true for at least one of these characters. The others help nobody. */
export const questionsFor = (characters: readonly Character[]): readonly ReadyQuestion[] =>
  QUESTIONS.filter(({ code }) => {
    const concept = { any: factsOf(code) };
    return characters.some((character) => conceptTruth(character, concept) === true);
  });
