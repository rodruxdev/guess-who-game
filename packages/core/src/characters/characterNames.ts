import { toWords } from "../shared";
import { AVATAR_COMMON_WORDS } from "./avatar/commonWords";
import { AVATAR_OTHER_NAMES } from "./avatar/otherNames";
import type { Character } from "./character";

/** Part of many names, but they don't give anyone away. */
const TITLES = new Set([
  "aunt", "captain", "chief", "general", "guru", "king", "lady", "lord", "man", "master",
  "merchant", "monk", "prince", "princess", "professor", "queen", "the",
]);
/** Each series keeps its own words with its data. */
const COMMON_WORDS = new Set(AVATAR_COMMON_WORDS);
const MIN_LETTERS = 4;

const wordsOf = (text: string): string[] => toWords(text).trim().split(" ");

/**
 * Every name that gives a character away: the full one, plus each distinctive
 * word of it ("Toph" for "Toph Beifong"). Words shared by several characters or
 * used by a group ("Beifong") don't count. Short words only count when the rest
 * is a title ("Yue" for "Princess Yue"), because many are everyday words, such
 * as "Lee" in Spanish.
 */
export function namesFor(characters: readonly Character[]): Record<string, string[]> {
  const uses = new Map<string, number>();
  const groupWords = new Set<string>();
  for (const { name, attributes } of characters) {
    for (const word of new Set(wordsOf(name))) uses.set(word, (uses.get(word) ?? 0) + 1);
    if (Array.isArray(attributes.groups)) {
      attributes.groups.forEach((group) => wordsOf(group).forEach((word) => groupWords.add(word)));
    }
  }
  const isDistinctive = (word: string) =>
    uses.get(word) === 1 && !COMMON_WORDS.has(word) && !groupWords.has(word);
  const distinctiveWords = (name: string) => {
    const words = wordsOf(name).filter((word) => !TITLES.has(word));
    return words
      .filter((word) => word.length >= MIN_LETTERS || words.length === 1)
      .filter(isDistinctive);
  };
  return Object.fromEntries(
    characters.map(({ id, name }) => [id, [...new Set([name, ...distinctiveWords(name)])]]),
  );
}

/** What the AI can't write about each character: also its other names, such as "Blue Spirit". */
export function allNamesFor(characters: readonly Character[]): Record<string, string[]> {
  const names = namesFor(characters);
  return Object.fromEntries(
    characters.map(({ id, name }) => [id, [...names[id]!, ...(AVATAR_OTHER_NAMES[name] ?? [])]]),
  );
}
