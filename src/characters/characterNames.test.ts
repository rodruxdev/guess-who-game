// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createAvatarAdapter, namesFor } from "./index";

describe("names that give a character away", () => {
  it("adds distinctive words but no titles, shared words or group names", async () => {
    const { characters } = await createAvatarAdapter().loadSet();
    const names = namesFor(characters);
    const of = (name: string) => names[characters.find((card) => card.name === name)!.id];
    expect(of("Toph Beifong")).toEqual(["Toph Beifong", "toph"]);
    expect(of("King Bumi")).toEqual(["King Bumi", "bumi"]);
    expect(of("The Painted Lady")).toEqual(["The Painted Lady"]);
    expect(of("Ty Lee")).toEqual(["Ty Lee"]);
    expect(of("Aang")).toContain("Aang");
  });

  it("adds no everyday words of the series", async () => {
    const { characters } = await createAvatarAdapter().loadSet();
    const names = namesFor(characters);
    const of = (name: string) => names[characters.find((card) => card.name === name)!.id];
    expect(of("Cabbage Merchant")).toEqual(["Cabbage Merchant"]);
    expect(of("The Mechanist")).toEqual(["The Mechanist"]);
    expect(of("Long Feng")).toEqual(["Long Feng", "feng"]);
  });
});
