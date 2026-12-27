import { describe, expect, it } from "vitest";
import pool from "../../characters/avatar/pool.json";
import { fitName } from "./faceLayout";
import { NAME_BOX, NAME_LINES } from "./faces";

/** Average width of a letter of the font, as a share of its size. The real app measures each name. */
const LETTER = 0.58;

describe("names under the picture", () => {
  const fit = (name: string) =>
    fitName(name, { ...NAME_BOX, ...NAME_LINES, measure: (text) => text.length * LETTER });

  it.each([["Combustion", "Man"], ["Professor", "Zei"], ["Cabbage", "Merchant"]])(
    "writes %s %s large, on two lines",
    (...lines) => {
      const name = fit(lines.join(" "));
      expect(name.lines).toEqual(lines);
      expect(name.size).toBeGreaterThanOrEqual(43);
    },
  );

  it("keeps a short name on one line", () => {
    expect(fit("Koh").lines).toEqual(["Koh"]);
  });

  /* 264 pixels of the face are at least 62 on a phone 390 wide, so 39 become 9 */
  it.each(pool.map(({ name }) => name))("keeps %s readable on a phone", (name) => {
    expect(fit(name).size).toBeGreaterThanOrEqual(39);
  });
});
