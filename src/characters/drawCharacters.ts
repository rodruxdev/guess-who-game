import {
  UNKNOWN,
  type Character,
  type CharacterAttributes,
} from "./character";

/** Returns a number from 0 (included) to 1 (excluded), like `Math.random`. */
export type RandomSource = () => number;

export class PoolTooSmallError extends Error {
  readonly available: number;
  readonly required: number;

  constructor(available: number, required: number) {
    super(`The pool has ${available} characters and ${required} are required`);
    this.name = "PoolTooSmallError";
    this.available = available;
    this.required = required;
  }
}

const QUESTION_ATTRIBUTES = [
  "gender",
  "ageGroup",
  "hairColor",
  "facialHair",
  "eyeColor",
  "home",
] as const satisfies readonly (keyof CharacterAttributes)[];

const ENOUGH_VARIED_ATTRIBUTES = 4;
const MAX_ATTEMPTS = 20;

/**
 * Draws `count` different characters. The same pool and the same random
 * sequence always give the same draw.
 *
 * The rule: an attribute is "varied" when at least two of its known values
 * each appear on a sixth of the cards (4 of 24), so asking about it can
 * discard several cards. We shuffle until 4 of the 6 attributes above are
 * varied. After 20 attempts we keep the most varied draw we saw.
 */
export function drawCharacters(
  pool: readonly Character[],
  count: number,
  random: RandomSource
): Character[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError("count must be a positive whole number");
  }
  const unique = [...new Map(pool.map((card) => [card.id, card])).values()];
  if (unique.length < count) {
    throw new PoolTooSmallError(unique.length, count);
  }

  let best: Character[] = [];
  let bestScore = -1;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const drawn = shuffle(unique, random).slice(0, count);
    const score = countVariedAttributes(drawn);
    if (score > bestScore) {
      best = drawn;
      bestScore = score;
    }
    if (score >= ENOUGH_VARIED_ATTRIBUTES) break;
  }
  return best;
}

function countVariedAttributes(characters: readonly Character[]): number {
  const enoughCards = Math.max(2, Math.ceil(characters.length / 6));
  return QUESTION_ATTRIBUTES.filter((attribute) => {
    const cardsByValue = new Map<string, number>();
    for (const { attributes } of characters) {
      const value = attributes[attribute];
      if (value === UNKNOWN) continue;
      cardsByValue.set(value, (cardsByValue.get(value) ?? 0) + 1);
    }
    const commonValues = [...cardsByValue.values()].filter(
      (cards) => cards >= enoughCards
    );
    return commonValues.length >= 2;
  }).length;
}

/** Fisher-Yates on a copy. */
function shuffle<T>(items: readonly T[], random: RandomSource): T[] {
  const shuffled = [...items];
  for (let last = shuffled.length - 1; last > 0; last--) {
    const picked = Math.floor(random() * (last + 1));
    [shuffled[last], shuffled[picked]] = [shuffled[picked]!, shuffled[last]!];
  }
  return shuffled;
}
