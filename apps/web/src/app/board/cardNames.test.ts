import { describe, expect, it } from "vitest";
import { createAvatarAdapter } from "@whox-that/core/characters";
import { fitOnCard, READABLE_SIZE } from "../../scene/testing";

const { characters } = await createAvatarAdapter().loadSet();

/* The scene doesn't know the characters, so this is checked where both meet. */
describe("names under the picture", () => {
  it.each(characters.map(({ name }) => name))("keeps %s readable on a phone", (name) => {
    expect(fitOnCard(name).size).toBeGreaterThanOrEqual(READABLE_SIZE);
  });
});
