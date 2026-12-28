import { describe, expect, it } from "vitest";
import { brushOutline, strokePaths } from "./brush";
import { ELEMENT_KINDS, SYMBOL_PATHS } from "./symbols";

const numbers = (path: string) => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe("brush geometry", () => {
  it("samples curves and keeps the corners of straight lines", () => {
    const [line, curve] = strokePaths("M0,0 L10,0 L10,10Z M0,0 Q50,0 50,50");
    expect(line).toEqual({
      points: [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      closed: true,
    });
    expect(curve?.closed).toBe(false);
    expect(curve?.points.length).toBeGreaterThan(5);
    expect(curve?.points.at(-1)).toEqual([50, 50]);
  });

  it("makes an open stroke thin at both ends and wide in the middle", () => {
    const [stroke] = strokePaths("M0,0 L25,0 L50,0 L75,0 L100,0");
    if (!stroke) throw new Error("No stroke");
    const [outline, ...rest] = brushOutline(stroke, 10);
    if (!outline) throw new Error("No outline");
    expect(rest).toHaveLength(0);
    const width = (i: number) =>
      Math.abs((outline[i]?.[1] ?? 0) - (outline[outline.length - 1 - i]?.[1] ?? 0));
    expect(width(2)).toBeGreaterThan(width(0) * 2);
    expect(width(4)).toBeCloseTo(width(0));
  });

  it("turns a closed stroke into an outer and an inner edge", () => {
    const [stroke] = strokePaths("M0,0 L40,0 L40,40 L0,40Z");
    if (!stroke) throw new Error("No stroke");
    expect(brushOutline(stroke, 4)).toHaveLength(2);
  });
});

describe("element symbols", () => {
  it.each(ELEMENT_KINDS)("draws %s as closed shapes that fill most of the box", (kind) => {
    const path = SYMBOL_PATHS[kind];
    expect(path).toMatch(/^M.*Z$/);
    const values = numbers(path);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThanOrEqual(100);
    const xs = values.filter((_, i) => i % 2 === 0);
    const ys = values.filter((_, i) => i % 2 === 1);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(65);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(65);
  });

  it("uses the motifs of the approved design: a drop with two ripples, three stones", () => {
    const shapes = (path: string) => path.split("Z").filter(Boolean).length;
    /* the drop is a drawn line, so it has two edges */
    expect(shapes(SYMBOL_PATHS.water)).toBe(4);
    expect(shapes(SYMBOL_PATHS.earth)).toBe(3);
    expect(shapes(SYMBOL_PATHS.fire)).toBe(2);
    expect(shapes(SYMBOL_PATHS.air)).toBe(4);
  });
});
