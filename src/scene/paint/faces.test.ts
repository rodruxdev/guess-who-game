import { describe, expect, it } from "vitest";
import { fitOnCard } from "../testing";

/* app/board/cardNames.test.ts checks the names of the real characters. */
describe("names under the picture", () => {
  it.each([["Combustion", "Man"], ["Professor", "Zei"], ["Cabbage", "Merchant"]])(
    "writes %s %s large, on two lines",
    (...lines) => {
      const name = fitOnCard(lines.join(" "));
      expect(name.lines).toEqual(lines);
      expect(name.size).toBeGreaterThanOrEqual(43);
    },
  );

  it("keeps a short name on one line", () => {
    expect(fitOnCard("Koh").lines).toEqual(["Koh"]);
  });
});
