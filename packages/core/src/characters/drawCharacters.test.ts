import { beforeAll, describe, expect, it } from "vitest";
import type { Character } from "./character";
import { drawCharacters, PoolTooSmallError } from "./drawCharacters";
import { createInventedAdapter } from "./testing/inventedAdapter";
import { createSeededRandom } from "./testing/seededRandom";

let pool: Character[];
beforeAll(async () => {
  pool = (await createInventedAdapter().loadSet()).characters;
});

const ids = (characters: readonly Character[]) => characters.map(({ id }) => id);

/** Copies of one character that differ only by id. */
const copies = (source: Character, count: number, prefix: string) =>
  Array.from({ length: count }, (_, index) => ({
    ...source,
    id: `${prefix}-${index}`,
  }));

describe("drawCharacters", () => {
  it("draws unique characters from the pool and leaves the pool unchanged", () => {
    const before = structuredClone(pool);
    const drawn = drawCharacters(pool, 10, createSeededRandom(1));

    expect(new Set(ids(drawn)).size).toBe(10);
    expect(pool).toEqual(expect.arrayContaining(drawn));
    expect(pool).toEqual(before);
  });

  it("repeats a draw with the same seed and changes it with another", () => {
    const draw = (seed: number) =>
      ids(drawCharacters(pool, 10, createSeededRandom(seed)));

    expect(draw(7)).toEqual(draw(7));
    expect(draw(7)).not.toEqual(draw(8));
  });

  it("can use the whole pool", () => {
    const drawn = drawCharacters(pool, 24, createSeededRandom(1));
    expect(ids(drawn).sort()).toEqual(ids(pool).sort());
  });

  it("throws a typed error when the pool is too small", () => {
    const draw = () =>
      drawCharacters(pool.slice(0, 23), 24, createSeededRandom(1));

    expect(draw).toThrow(PoolTooSmallError);
    expect(draw).toThrow(
      expect.objectContaining({ available: 23, required: 24 })
    );
  });

  it("does not count a repeated character twice", () => {
    expect(() =>
      drawCharacters([...pool.slice(0, 5), pool[0]!], 6, createSeededRandom(1))
    ).toThrow(expect.objectContaining({ available: 5, required: 6 }));
  });

  it.each([0, -1, 1.5, NaN])("rejects a count of %d", (count) => {
    expect(() => drawCharacters(pool, count, createSeededRandom(1))).toThrow(
      RangeError
    );
  });

  it("prefers draws whose attributes split the cards", () => {
    // About half of all plain draws from this pool have fewer than two of the
    // rare kind, which would leave no question worth asking.
    const rare = copies(pool[1]!, 10, "rare");
    const lopsided = [...copies(pool[0]!, 30, "common"), ...rare];

    for (let seed = 0; seed < 50; seed++) {
      const drawn = drawCharacters(lopsided, 6, createSeededRandom(seed));
      const rareCount = ids(drawn).filter((id) => id.startsWith("rare")).length;
      expect(rareCount).toBeGreaterThanOrEqual(2);
      expect(rareCount).toBeLessThanOrEqual(4);
    }
  });

  it("still draws when nothing in the pool varies", () => {
    const same = copies(pool[0]!, 30, "same");
    expect(drawCharacters(same, 24, createSeededRandom(1))).toHaveLength(24);
  });
});
