import { beforeAll, describe, expect, it } from "vitest";
import { characterSchema, characterSetSchema, type Character } from "./character";
import { createInventedAdapter } from "./testing/inventedAdapter";

let valid: Character;
beforeAll(async () => {
  valid = (await createInventedAdapter(1).loadSet()).characters[0]!;
});

const withAttributes = (changes: Record<string, unknown>) => ({
  ...valid,
  attributes: { ...valid.attributes, ...changes },
});

describe("characterSchema", () => {
  it("accepts a character without a picture and with explicit unknowns", () => {
    const character = withAttributes({
      kind: "unknown",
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
    });
    expect(characterSchema.parse(character)).toEqual(character);
  });

  it.each([
    ["a missing attribute", { eyeColor: undefined }],
    ["a value outside the vocabulary", { hairColor: "sea foam" }],
    ["an attribute that is not in the format", { shoeSize: "42" }],
    ["unknown hidden inside a list", { abilities: ["flight", "unknown"] }],
    ["a repeated tag", { roles: ["sailor", "sailor"] }],
    ["a hair color without hair", { hairPresent: "no", hairColor: "red" }],
    ["hair without a hair color", { hairPresent: "yes", hairColor: "none" }],
  ])("rejects %s", (_case, changes) => {
    expect(characterSchema.safeParse(withAttributes(changes)).success).toBe(
      false
    );
  });

  it.each(["http://portraits.test/a.png", "javascript:alert(1)", "", undefined])(
    "rejects the picture URL %j",
    (pictureUrl) => {
      expect(characterSchema.safeParse({ ...valid, pictureUrl }).success).toBe(
        false
      );
    }
  );
});

describe("characterSetSchema", () => {
  it("rejects two characters with the same id", () => {
    const set = { id: "town", name: "Town", characters: [valid, valid] };
    expect(characterSetSchema.safeParse(set).success).toBe(false);
  });
});
