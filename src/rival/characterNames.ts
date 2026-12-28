import type { Character } from "../characters";
import { toWords } from "../game";

/** Titles and everyday words that are part of a name but don't give anyone away. */
const COMMON_WORDS = new Set(
  (
    "aunt cabbage captain chief general guru king lady long lord man master mechanist merchant " +
    "monk painted prince princess professor queen the"
  ).split(" "),
);
const MIN_LETTERS = 4;

const wordsOf = (text: string): string[] => toWords(text).trim().split(" ");

/**
 * Every name that gives a character away: the full one, plus each distinctive
 * word of it ("Toph" for "Toph Beifong"). Words shared by several characters or
 * used by a group ("Beifong") don't count.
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
    word.length >= MIN_LETTERS &&
    uses.get(word) === 1 &&
    !COMMON_WORDS.has(word) &&
    !groupWords.has(word);
  return Object.fromEntries(
    characters.map(({ id, name }) => [
      id,
      [...new Set([name, ...wordsOf(name).filter(isDistinctive)])],
    ]),
  );
}
