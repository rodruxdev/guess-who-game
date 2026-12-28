import { describe, expect, it } from "vitest";
import { boardMetrics, gridFor, placements, riserFor, RIVAL_GRID } from "./layout";
import { isOnFloor, PILLAR_FOOT, pillarsOf, platformOf, propsOf, railingOf } from "./terrace";
import type { BoardLayout } from "../types";
import { skySheet } from "./views";

const LAYOUTS: BoardLayout[] = ["desktop", "portrait", "landscape"];

/** The player's wooden plate with the turn cloth, and the rival's stone platform. */
function boxes(layout: BoardLayout) {
  const { player } = placements(layout);
  const { width, depth } = boardMetrics(gridFor(layout), riserFor(layout));
  const platform = platformOf(layout);
  return [
    { x: player.x, z: player.z, width: width + 0.92, depth: depth + 0.92 },
    { ...platform, width: platform.width + 0.42, depth: platform.depth + 0.42 },
  ];
}

const overlaps = (
  a: { x: number; z: number; width: number; depth: number },
  b: { x: number; z: number; width: number; depth: number },
) =>
  Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.z - b.z) < (a.depth + b.depth) / 2;

describe.each(LAYOUTS)("terrace furniture, %s", (layout) => {
  it("has one pillar for each element, on the floor and clear of both boards", () => {
    const pillars = pillarsOf(layout);
    expect(pillars.map(({ kind }) => kind).sort()).toEqual(["air", "earth", "fire", "water"]);
    for (const { x, z } of pillars) {
      const foot = { x, z, width: PILLAR_FOOT, depth: PILLAR_FOOT };
      for (const dx of [-0.5, 0.5])
        for (const dz of [-0.5, 0.5])
          expect(isOnFloor(x + dx * PILLAR_FOOT, z + dz * PILLAR_FOOT)).toBe(true);
      for (const box of boxes(layout)) expect(overlaps(foot, box)).toBe(false);
    }
  });

  it("roots every tree, shrub and pole on the floor, never in a board", () => {
    for (const { x, z } of propsOf(layout)) {
      expect(isOnFloor(x, z)).toBe(true);
      for (const box of boxes(layout))
        expect(overlaps({ x, z, width: 0.2, depth: 0.2 }, box)).toBe(false);
    }
  });

  it("has a railing around the boards that never runs into them", () => {
    const parts = railingOf(layout);
    expect(parts.filter(({ kind }) => kind === "panel").length).toBeGreaterThan(8);
    for (const { x, z, length, turn } of parts)
      for (const end of [-0.5, 0, 0.5]) {
        const at = {
          x: x + Math.cos(turn) * length * end,
          z: z - Math.sin(turn) * length * end,
          width: 0.24,
          depth: 0.24,
        };
        expect(isOnFloor(at.x, at.z)).toBe(true);
        for (const box of boxes(layout)) expect(overlaps(at, box)).toBe(false);
      }
  });

  it("keeps the rival's board on its platform", () => {
    const { rival } = placements(layout);
    const { width } = boardMetrics(RIVAL_GRID, 0);
    expect(platformOf(layout).width).toBeGreaterThan((width + 0.92) * 0.66);
    expect(rival.y).toBeGreaterThan(platformOf(layout).height);
  });
});

describe("painted sky", () => {
  it.each([
    [970, 900],
    [390, 844],
    [844, 390],
    [2000, 900],
  ])("covers the whole screen at %i x %i with its farthest sheet", (width, height) => {
    for (const sway of [-1, 0, 1]) {
      const { x, y, size } = skySheet(0, { x: 0.02, y: 0.14 }, { x: sway, y: sway }, width, height);
      expect(Math.abs(x) + width / 2).toBeLessThanOrEqual(size / 2);
      expect(y + size / 2).toBeGreaterThanOrEqual(height / 2);
      expect(y - size / 2).toBeLessThanOrEqual(-height / 2);
    }
  });

  it("slides near sheets farther than distant ones", () => {
    const move = (depth: number) =>
      skySheet(depth, { x: 0.02, y: 0 }, { x: 1, y: 0 }, 970, 900).x -
      skySheet(depth, { x: 0.02, y: 0 }, { x: -1, y: 0 }, 970, 900).x;
    expect(Math.abs(move(1.15))).toBeGreaterThan(Math.abs(move(0.25)));
    expect(move(0)).toBeCloseTo(0);
  });
});
