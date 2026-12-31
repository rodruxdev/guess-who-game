import { expect, it } from "vitest";
import { allNamesFor, createAvatarAdapter, findName } from "../characters";
import { mentions } from "../game";
import { LANGUAGES, questionAbout } from "../shared";
import { shortAnswer, statement } from "./phrases";
import { ALL_CONCEPTS } from "./vocabulary";

const { characters } = await createAvatarAdapter().loadSet();
const names = Object.values(allNamesFor(characters)).flat();

/** Everything that the scripted rival can say about one fact: normal texts of a game. */
const texts = LANGUAGES.flatMap((language) =>
  ALL_CONCEPTS.flatMap((concept) => [
    questionAbout(concept.say, language),
    ...[true, false].flatMap((isTrue) => [
      statement([{ concept, isTrue }], language),
      shortAnswer(concept, isTrue, false, language),
    ]),
  ]),
);

/** Some have a name as it is, such as "Azula's team". Today's rules also see it, so here it doesn't count. */
const inAnotherForm = (text: string) =>
  findName(text, names.filter((name) => !mentions(text, [name])));

it("no normal text has a name in another form", () => {
  expect(texts.length).toBeGreaterThan(1_000);
  expect(texts.filter((text) => inAnotherForm(text) !== undefined)).toEqual([]);
  // Also when they are together in one long text.
  for (const language of LANGUAGES) {
    const long = ALL_CONCEPTS.map((concept) => statement([{ concept, isTrue: true }], language)).join(" ");
    expect(long.length).toBeGreaterThan(2_000);
    expect(inAnotherForm(long)).toBeUndefined();
  }
});
