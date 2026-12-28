import type { CharacterSetAdapter } from "../adapter";
import { characterSetSchema, UNKNOWN } from "../character";

/**
 * A made-up set in a made-up source format. It shares no code, ids or
 * vocabulary with the Avatar set, so it proves that the common format and the
 * draw don't depend on Avatar.
 */
type Townsperson = [
  label: string,
  pronoun: "she" | "he" | "they",
  years: number | null,
  hair: "black" | "brown" | "red" | "blond" | "bald" | null,
  beard: boolean | null,
  district: "harbor" | "orchard" | "mill",
  job: string,
];

const TOWNSPEOPLE: Townsperson[] = [
  ["Brindle Oakum", "he", 44, "brown", true, "harbor", "sailor"],
  ["Tansy Quillfeather", "she", 31, "red", false, "orchard", "beekeeper"],
  ["Odo Marrowby", "he", 70, "bald", true, "mill", "miller"],
  ["Pella Wickstone", "she", 9, "blond", false, "mill", "student"],
  ["Corvin Dapplegate", "he", 16, "black", false, "harbor", "apprentice"],
  ["Isolde Fenwhistle", "she", 68, "black", false, "orchard", "doctor"],
  ["Rook Tallowmere", "they", 27, "red", false, "harbor", "musician"],
  ["Nettie Cobblepot-Lane", "she", 52, "brown", false, "mill", "baker"],
  ["Barnaby Sprocket", "he", 38, "black", true, "mill", "clockmaker"],
  ["Wren Hollowell", "they", 14, "blond", false, "orchard", "student"],
  ["Gustav Plumridge", "he", 61, "red", true, "orchard", "gardener"],
  ["Lark Emberley", "she", 23, "brown", false, "harbor", "sailor"],
  ["Milo Thistledown", "he", 8, "red", false, "orchard", "student"],
  ["Hesper Vantongue", "she", 40, "black", false, "harbor", "captain"],
  ["Jory Pebblewick", "he", null, "blond", null, "mill", "postman"],
  ["Della Moorcrumb", "she", 75, "bald", false, "mill", "baker"],
  ["Fitch Underbough", "he", 33, "brown", true, "orchard", "carpenter"],
  ["Sable Quickwater", "she", 17, "black", false, "harbor", "diver"],
  ["Anselm Dustcote", "he", 49, "bald", true, "mill", "teacher"],
  ["Poppet Larkspindle", "she", 7, null, false, "orchard", "student"],
  ["Yarrow Stiltman", "they", 36, "blond", true, "harbor", "acrobat"],
  ["Cressida Nib", "she", 29, "red", false, "mill", "printer"],
  ["Tobble Grindlewax", "he", 66, "brown", false, "harbor", "candlemaker"],
  ["Una Saltmarrow", "she", 12, "brown", false, "harbor", "student"],
];

const GENDERS = { she: "female", he: "male", they: "other" } as const;
const flag = (value: boolean | null) =>
  value === null ? UNKNOWN : value ? "yes" : "no";

function ageGroup(years: number | null) {
  if (years === null) return UNKNOWN;
  if (years < 13) return "child";
  if (years < 20) return "teen";
  return years < 60 ? "adult" : "elder";
}

export function createInventedAdapter(
  size = TOWNSPEOPLE.length
): CharacterSetAdapter {
  return {
    loadSet: () =>
      Promise.resolve(
        characterSetSchema.parse({
          id: "invented-town",
          name: "Invented town",
          characters: TOWNSPEOPLE.slice(0, size).map(
            ([label, pronoun, years, hair, beard, district, job], index) => ({
              id: `resident-${index + 1}`,
              name: label,
              pictureUrl: null,
              attributes: {
                kind: "human",
                gender: GENDERS[pronoun],
                ageGroup: ageGroup(years),
                hairPresent: flag(hair === null ? null : hair !== "bald"),
                hairColor: hair === "bald" ? "none" : (hair ?? UNKNOWN),
                facialHair: flag(beard),
                eyeColor: UNKNOWN,
                home: district,
                groups: [],
                abilities: UNKNOWN,
                roles: [job],
                traits: UNKNOWN,
              },
            })
          ),
        })
      ),
    // One resident has no portrait, as happens with a real source.
    resolvePictures: (characters) =>
      Promise.resolve({
        characters: characters.map((character) => ({
          ...character,
          pictureUrl:
            character.id === "resident-3"
              ? null
              : `https://portraits.test/${character.id}.png`,
        })),
        failures: characters
          .filter(({ id }) => id === "resident-3")
          .map(({ id }) => ({
            characterId: id,
            reason: "invalid-response" as const,
          })),
      }),
  };
}
