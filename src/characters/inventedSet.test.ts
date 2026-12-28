import { describe, expect, it } from "vitest";
import { createSeededRandom } from "./testing/seededRandom";
import { createInventedAdapter } from "./testing/inventedAdapter";
import { drawCharacters, PoolTooSmallError } from ".";

describe("a set that is not Avatar", () => {
  it("goes from its own source to 24 cards, one of them without a picture", async () => {
    const adapter = createInventedAdapter();
    const { characters } = await adapter.loadSet();
    const drawn = drawCharacters(characters, 24, createSeededRandom(3));
    const { characters: cards, failures } = await adapter.resolvePictures(drawn);

    expect(cards.map(({ id }) => id)).toEqual(drawn.map(({ id }) => id));
    expect(
      cards.filter(({ pictureUrl }) => pictureUrl === null).map(({ name }) => name)
    ).toEqual(["Odo Marrowby"]);
    expect(failures).toEqual([
      { characterId: "resident-3", reason: "invalid-response" },
    ]);
  });

  it("works with a tiny set, which cannot fill a full board", async () => {
    const { characters } = await createInventedAdapter(3).loadSet();
    expect(drawCharacters(characters, 3, createSeededRandom(1))).toHaveLength(3);
    expect(() =>
      drawCharacters(characters, 24, createSeededRandom(1))
    ).toThrow(PoolTooSmallError);
  });
});
