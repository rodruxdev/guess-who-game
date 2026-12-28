import { z } from "zod";

/** Explicit "we don't know". Never replace it with a guess. */
export const UNKNOWN = "unknown";

/** A short machine-readable word such as "fire-nation". The UI translates it. */
const codeSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

/** An empty list means "known to have none", which is not the same as unknown. */
const codeListSchema = z.union([
  z.literal(UNKNOWN),
  z
    .array(codeSchema.refine((code) => code !== UNKNOWN))
    .refine((codes) => new Set(codes).size === codes.length, "Repeated code"),
]);

const yesNoSchema = z.enum(["yes", "no", UNKNOWN]);

export const attributesSchema = z
  .strictObject({
    kind: z.enum(["human", "animal", "spirit", UNKNOWN]),
    gender: z.enum(["female", "male", "other", UNKNOWN]),
    ageGroup: z.enum(["child", "teen", "adult", "elder", UNKNOWN]),
    /** Hair on the head. Fur and feathers are traits, not hair. */
    hairPresent: yesNoSchema,
    /** "none" exactly when `hairPresent` is "no". */
    hairColor: z.enum([
      "black",
      "brown",
      "blond",
      "red",
      "gray",
      "white",
      "other",
      "none",
      UNKNOWN,
    ]),
    facialHair: yesNoSchema,
    eyeColor: z.enum([
      "blue",
      "brown",
      "gold",
      "gray",
      "green",
      "other",
      UNKNOWN,
    ]),
    /** The main place or people the character belongs to. */
    home: codeSchema,
    /** Smaller groups: teams, families, orders. */
    groups: codeListSchema,
    abilities: codeListSchema,
    roles: codeListSchema,
    /** A few short things that can be seen in the picture. */
    traits: codeListSchema,
  })
  .refine(
    ({ hairPresent, hairColor }) =>
      (hairPresent === "no") === (hairColor === "none"),
    { path: ["hairColor"], message: "Hair color must match hair presence" }
  );

export const characterSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(60),
  /** null: no picture, so the UI shows a card with the name. */
  pictureUrl: z.url({ protocol: /^https$/ }).nullable(),
  attributes: attributesSchema,
});

export const characterSetSchema = z.strictObject({
  id: codeSchema,
  name: z.string().trim().min(1),
  characters: z
    .array(characterSchema)
    .min(1)
    .refine(
      (characters) =>
        new Set(characters.map(({ id }) => id)).size === characters.length,
      "Repeated character id"
    ),
});

export type CharacterAttributes = z.infer<typeof attributesSchema>;
export type Character = z.infer<typeof characterSchema>;
export type CharacterSet = z.infer<typeof characterSetSchema>;
