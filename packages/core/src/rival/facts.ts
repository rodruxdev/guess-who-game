import { anyOf, type Character, conceptTruth, type Truth } from "../characters";
import type { Claim, ClaimGroups } from "./understand";

const allOf = (truths: readonly Truth[]): Truth =>
  truths.includes(false) ? false : truths.includes(null) ? null : true;
const not = (truth: Truth): Truth => (truth === null ? null : !truth);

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
