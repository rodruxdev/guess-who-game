import type { Character } from "../characters";
import { type Claim, type ClaimGroups, valuesOf } from "./understand";
import type { Concept, Fact } from "./vocabulary";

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

const anyOf = (truths: readonly Truth[]): Truth =>
  truths.includes(true) ? true : truths.includes(null) ? null : false;
const allOf = (truths: readonly Truth[]): Truth =>
  truths.includes(false) ? false : truths.includes(null) ? null : true;
const not = (truth: Truth): Truth => (truth === null ? null : !truth);

export const conceptTruth = (character: Character, { any }: Concept): Truth =>
  anyOf(any.map((fact) => factTruth(character, fact)));

export const claimTruth = (character: Character, { concept, negated }: Claim): Truth =>
  negated ? not(conceptTruth(character, concept)) : conceptTruth(character, concept);

export function groupsTruth(character: Character, groups: ClaimGroups): Truth {
  return allOf(
    groups.map((claims) => {
      const truths = claims.map((claim) => claimTruth(character, claim));
      // "Without a beard or a mustache" means neither of them.
      return claims.every(({ negated }) => negated) ? allOf(truths) : anyOf(truths);
    }),
  );
}
