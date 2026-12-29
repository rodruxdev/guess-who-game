// @vitest-environment node
import { describe, expect, it } from "vitest";
import { toWords } from "../shared";
import { createAvatarAdapter, namesFor } from "./index";

const { characters } = await createAvatarAdapter().loadSet();
const names = namesFor(characters);
const of = (name: string) => names[characters.find((card) => card.name === name)!.id];
/** Who a message names, as the rules read it. */
const namedIn = (text: string) =>
  characters
    .filter(({ id }) => names[id]!.some((name) => toWords(text).includes(toWords(name))))
    .map(({ name }) => name);

describe("names that give a character away", () => {
  it("adds distinctive words but no titles, shared words or group names", () => {
    expect(of("Toph Beifong")).toEqual(["Toph Beifong", "toph"]);
    expect(of("King Bumi")).toEqual(["King Bumi", "bumi"]);
    expect(of("The Painted Lady")).toEqual(["The Painted Lady"]);
    expect(of("Ty Lee")).toEqual(["Ty Lee"]);
    expect(of("Aang")).toContain("Aang");
  });

  it.each([
    ["Is it Yue?", "Princess Yue"],
    ["¿Es la princesa Yue?", "Princess Yue"],
    ["¿Es Zei?", "Professor Zei"],
    ["É o professor Zei?", "Professor Zei"],
    ["Is it Wu?", "Aunt Wu"],
    ["É a tia Wu?", "Aunt Wu"],
    ["Is it Yu?", "Master Yu"],
    ["¿Es el maestro Yu?", "Master Yu"],
  ])("finds a short name after a title: %s", (text, name) => {
    expect(namedIn(text)).toEqual([name]);
  });
});

/**
 * The names of the pool that are also everyday words, found with dictionaries of the three
 * languages. A name that isn't noticed can end the game unfairly, and a word taken for a name only
 * costs a confirmation or another wording. So a word is left out only if people need it to ask.
 * These are also in a dictionary, but nobody would use them to ask, so they still count: azula,
 * chit, momo, pipsqueak, tong and tyro.
 */
describe("names that are also everyday words", () => {
  it.each([
    // In names of two short words, only the whole name counts.
    ["¿Lee muchos libros?", "Ty Lee", "Spanish for reading"],
    ["Does he have ten fingers?", "Lu Ten", "a number"],
    ["Is she sitting on something?", "On Ji", "a preposition"],
    ["¿Sabe kung fu?", "Xin Fu", "a martial art"],
    ["Eu hei de ganhar", "Hei Bai", "a Portuguese verb"],
    ["Does he look wan and tired?", "Wan Shi Tong", "pale"],
    // Longer words of this series, listed in `avatar/commonWords.ts`.
    ["Does he use combustion?", "Combustion Man", "an ability"],
    ["¿Usa la combustión?", "Combustion Man", "the same in Spanish"],
    ["Is he the one who sang in the cave?", "Chit Sang", "the past of sing"],
    ["Does she have long hair?", "Long Feng", "about hair"],
    ["Is he a merchant with a cabbage?", "Cabbage Merchant", "a job and its product"],
    ["Is she wearing painted wood?", "The Painted Lady", "about looks"],
    ["Is he a mechanist?", "The Mechanist", "a job"],
  ])("%s doesn't name anyone: a word of %s is %s", (text, name) => {
    expect(namedIn(text)).toEqual([]);
    expect(namedIn(`Is it ${name}?`)).toEqual([name]);
  });

  it.each([
    // Their only name, so it always counts.
    ["Does she have jet black hair?", "Jet"],
    ["Did he sing a song?", "Song"],
    ["Was she born in June?", "June"],
    ["Does she carry a lily?", "Lily"],
    ["É uma ursa?", "Ursa"],
    ["Eu bato na porta", "Bato"],
    // The word that people use for them. A question about anyone else rarely has it.
    ["Is he a duke?", "The Duke"],
    ["Can he lift a boulder?", "The Boulder"],
    ["Does she wear a poppy?", "Poppy Beifong"],
  ])("%s names %s, because nothing else would", (text, name) => {
    expect(namedIn(text)).toEqual([name]);
  });
});
