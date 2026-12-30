import { describe, expect, it } from "vitest";
import { LANGUAGES, QUESTION_CODES, QUESTIONS, questionText } from "../shared";
import { allNamesFor, type Character, createAvatarAdapter, drawCharacters, findName, questionsFor } from "./index";
import { createInventedAdapter } from "./testing/inventedAdapter";
import { createSeededRandom } from "./testing/seededRandom";

const { characters: pool } = await createAvatarAdapter().loadSet();
const { characters: invented } = await createInventedAdapter().loadSet();
const somebody = invented[0]!;

const withAttributes = (attributes: Partial<Character["attributes"]>): Character => ({
  ...somebody,
  attributes: { ...somebody.attributes, ...attributes },
});
const codesFor = (...characters: Character[]) => questionsFor(characters).map(({ code }) => code);

describe("the ready-made questions", () => {
  it("have a code made from their facts, and a text in each language", () => {
    expect(QUESTIONS).toContainEqual({ code: "hairColor:brown", topic: "hairAndEyes" });
    expect(LANGUAGES.map((language) => questionText("hairColor:brown", language))).toEqual([
      "¿Tu personaje tiene el pelo castaño?",
      "Seu personagem tem cabelo castanho?",
      "Does your character have brown hair?",
    ]);
    expect(questionText("roles:royal+roles:ruler", "en")).toBe("Is your character royalty or a ruler?");
    expect(questionText("abilities:airbending", "en")).toBe("Can your character bend air?");
  });

  it("are all different, and fit on a phone by topic", () => {
    expect(new Set(QUESTION_CODES).size).toBe(QUESTIONS.length);
    for (const language of LANGUAGES) {
      expect(new Set(QUESTION_CODES.map((code) => questionText(code, language))).size).toBe(QUESTIONS.length);
    }
    for (const topic of new Set(QUESTIONS.map((question) => question.topic))) {
      expect(QUESTIONS.filter((question) => question.topic === topic).length).toBeLessThanOrEqual(25);
    }
  });

  it("never name a character, so none of them is a guess", () => {
    const names = Object.values(allNamesFor(pool)).flat();
    const texts = LANGUAGES.flatMap((language) => QUESTION_CODES.map((code) => questionText(code, language)));
    expect(findName("Is your character in Azula's team?", names)).toBeDefined();
    expect(texts.filter((text) => findName(text, names) !== undefined)).toEqual([]);
  });

  it("are all true for somebody", () => {
    expect(questionsFor(pool)).toEqual(QUESTIONS);
  });
});

describe("the questions of a game", () => {
  it("are the ones that are true for at least one of its characters", () => {
    const bald = withAttributes({ hairPresent: "no", hairColor: "none", eyeColor: "unknown", roles: ["ruler"] });
    const brown = withAttributes({ hairPresent: "yes", hairColor: "brown", eyeColor: "blue", roles: [] });

    expect(codesFor(bald)).toEqual(expect.arrayContaining(["hairPresent:no", "roles:royal+roles:ruler"]));
    // False, and not known.
    expect(codesFor(bald)).not.toContain("hairColor:brown");
    expect(codesFor(bald)).not.toContain("eyeColor:blue");
    expect(codesFor(bald, brown)).toEqual(
      expect.arrayContaining(["hairPresent:no", "hairColor:brown", "eyeColor:blue", "roles:royal+roles:ruler"]),
    );
    expect(codesFor()).toEqual([]);
  });

  it("are enough in every topic", () => {
    for (let seed = 0; seed < 20; seed++) {
      const questions = questionsFor(drawCharacters(pool, 24, createSeededRandom(seed)));
      expect(new Set(questions.map(({ topic }) => topic)).size).toBe(7);
      expect(questions.length).toBeGreaterThan(40);
    }
  });
});
