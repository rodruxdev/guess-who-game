import { Matrix4, Ray, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { cardAt, type HitCard } from "./hit";
import {
  boardMetrics,
  CARD,
  CARD_COUNT,
  cellOf,
  gridFor,
  pickLayout,
  quadrantOf,
  riserFor,
  RIVAL_GRID,
  rivalQuadrantOf,
} from "./layout";

const all = Array.from({ length: CARD_COUNT }, (_, i) => i);

describe("grids", () => {
  it("uses 4x6 on portrait phones and 6x4 elsewhere", () => {
    expect(gridFor("portrait")).toEqual({ cols: 4, rows: 6 });
    expect(gridFor("landscape")).toEqual({ cols: 6, rows: 4 });
    expect(gridFor("desktop")).toEqual({ cols: 6, rows: 4 });
  });

  it.each([
    [1000, 900, "desktop"],
    [390, 844, "portrait"],
    [360, 740, "portrait"],
    [844, 390, "landscape"],
    [768, 1024, "desktop"],
  ] as const)("picks a layout for %i x %i", (width, height, expected) => {
    expect(pickLayout(width, height)).toBe(expected);
  });
});

describe("quadrants", () => {
  it.each(["desktop", "portrait"] as const)("splits the %s board into four equal parts", (layout) => {
    const grid = gridFor(layout);
    const kinds = all.map((i) => quadrantOf(i, grid));
    for (const kind of ["water", "fire", "air", "earth"])
      expect(kinds.filter((k) => k === kind)).toHaveLength(6);
    expect(kinds[0]).toBe("water");
    expect(kinds[grid.cols - 1]).toBe("fire");
    expect(kinds[CARD_COUNT - grid.cols]).toBe("air");
    expect(kinds[CARD_COUNT - 1]).toBe("earth");
  });

  it("shows the rival's quadrants in the same places when seen from behind", () => {
    for (const position of all)
      expect(rivalQuadrantOf(position)).toBe(quadrantOf(CARD_COUNT - 1 - position, RIVAL_GRID));
  });
});

describe("board measures", () => {
  it.each(["desktop", "portrait"] as const)(
    "gives every lowered card on the %s board its own place",
    (layout) => {
      const grid = gridFor(layout);
      const board = boardMetrics(grid, riserFor(layout));
      for (const position of all) {
        const { col, row } = cellOf(position, grid);
        const { x, z } = board.hinge(position);
        expect(Math.abs(x) + CARD.width / 2).toBeLessThan(board.width / 2);
        expect(z).toBeGreaterThan(board.zBack(row));
        expect(z + CARD.height).toBeLessThan(board.zBack(row) + board.pitch.z);
        if (col > 0) expect(x - board.hinge(position - 1).x).toBeGreaterThan(CARD.width);
      }
    },
  );
});

describe("card targets", () => {
  /* two cards, one behind the other, seen from the front and above */
  const card = (z: number, down: boolean): HitCard => ({
    down,
    standing: new Matrix4().makeTranslation(0, 0, z),
    lying: new Matrix4().makeTranslation(0, 0, z).multiply(new Matrix4().makeRotationX(Math.PI / 2)),
  });
  const from = new Vector3(0, 6, 10);
  const towards = (x: number, y: number, z: number) =>
    new Ray(from, new Vector3(x, y, z).sub(from).normalize());

  it("finds the nearest standing card", () => {
    expect(cardAt(towards(0, 0.7, 0), [card(-1.5, false), card(0, false)])).toBe(1);
  });

  it("finds a lowered card where it lies", () => {
    expect(cardAt(towards(0, 0, 0.7), [card(-1.5, false), card(0, true)])).toBe(1);
  });

  it("prefers a real card over the empty place of a lowered one", () => {
    expect(cardAt(towards(0, 0.9, -1.5), [card(-1.5, false), card(0, true)])).toBe(0);
    expect(cardAt(towards(0, 1.2, 0), [card(-9, false), card(0, true)])).toBe(1);
  });

  it("finds nothing outside the cards", () => {
    expect(cardAt(towards(3, 0.7, 0), [card(0, false)])).toBeNull();
  });
});
