import { describe, expect, it } from "vitest";
import { fitOnCard } from "../testing";
import { drawFace } from "./faces";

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

describe("a card without a picture", () => {
  it("has a border around the whole card", () => {
    let path: string[] = [];
    const strokes: string[][] = [];
    const steps: Record<string, unknown> = {
      beginPath: () => (path = []),
      roundRect: () => path.push("card"),
      stroke: () => strokes.push(path),
      measureText: (text: string) => ({ width: text.length * 20 }),
    };
    const pen = new Proxy(steps, {
      get: (target, key: string) => target[key] ?? (() => undefined),
      set: () => true,
    });
    drawFace(pen as unknown as CanvasRenderingContext2D, "Zuko", null);
    expect(strokes).toContainEqual(["card"]);
  });
});
