import { describe, expect, it } from "vitest";
import { LANGUAGES, NICKNAMES, nicknameText } from "../shared";
import { allNamesFor, createAvatarAdapter, findName } from "./index";

const textsIn = (language: (typeof LANGUAGES)[number]) => NICKNAMES.map((code) => nicknameText(code, language));

describe("the nicknames", () => {
  it("have a code and a name in each language", () => {
    expect(NICKNAMES).toHaveLength(24);
    expect(LANGUAGES.map((language) => nicknameText("dolphin", language))).toEqual(["Delfín", "Golfinho", "Dolphin"]);
  });

  it.each(LANGUAGES)("are different, short names with a capital letter: %s", (language) => {
    const names = textsIn(language);
    expect(new Set(names).size).toBe(names.length);
    // 12 letters still fit next to the number of cards.
    for (const name of names) expect(name).toMatch(/^\p{Lu}[\p{Ll}-]{3,11}$/u);
  });

  it("aren't the name of a character", async () => {
    const { characters } = await createAvatarAdapter().loadSet();
    const names = Object.values(allNamesFor(characters)).flat();
    expect(LANGUAGES.flatMap(textsIn).filter((text) => findName(text, names) !== undefined)).toEqual([]);
  });
});
