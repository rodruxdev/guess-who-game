import type { BoardLayout } from "../types";
import type { ElementKind } from "../symbols/symbols";

export const CARD_COUNT = 24;

export interface Grid {
  cols: number;
  rows: number;
}

/** Card size in scene units. All other measures follow from it. */
export const CARD = { width: 1.04, height: 1.34, thickness: 0.07 } as const;

export const RIVAL_GRID: Grid = { cols: 6, rows: 4 };
export const RIVAL_SCALE = 0.66;
/** Height of a board from its plate to the lowest step. */
export const SKIRT = 0.5;
export const PLAYER_LEAN = 0.2;
export const RIVAL_LEAN = 0.12;

const PITCH = { x: 1.13, z: 1.5 };
const CROSS = { x: 0.26, z: 0.2 };
const HINGE = { forward: 0.15, lift: 0.085 };
const MARGIN = 0.2;

export function gridFor(layout: BoardLayout): Grid {
  return layout === "portrait" ? { cols: 4, rows: 6 } : { cols: 6, rows: 4 };
}

/**
 * Height of a step between two rows of the player's cards. A higher step shows more of
 * the lowered cards behind a standing one. On phones it would make the cards smaller.
 */
export const riserFor = (layout: BoardLayout): number => (layout === "desktop" ? 0.75 : 0.5);

/** The layout that fits a container. The caller may choose another one. */
export function pickLayout(width: number, height: number): BoardLayout {
  if (width > height && height <= 500 && width <= 1000) return "landscape";
  return width / height < 0.65 ? "portrait" : "desktop";
}

/** Column from the left and row from the back, as the owner of the board sees them. */
export function cellOf(position: number, grid: Grid) {
  return { col: position % grid.cols, row: Math.floor(position / grid.cols) };
}

function quadrantAt(col: number, row: number, grid: Grid): ElementKind {
  const left = col < grid.cols / 2;
  if (row < grid.rows / 2) return left ? "water" : "fire";
  return left ? "air" : "earth";
}

export function quadrantOf(position: number, grid: Grid): ElementKind {
  const { col, row } = cellOf(position, grid);
  return quadrantAt(col, row, grid);
}

/** Quadrant of a rival's card. The player looks from behind and still finds water at the back left. */
export function rivalQuadrantOf(position: number, grid: Grid = RIVAL_GRID): ElementKind {
  const { col, row } = cellOf(position, grid);
  return quadrantAt(grid.cols - 1 - col, grid.rows - 1 - row, grid);
}

export interface BoardMetrics {
  width: number;
  depth: number;
  /** Center of a column. */
  x: (col: number) => number;
  /** Back edge of a row. Rows grow toward the owner. */
  zBack: (row: number) => number;
  /** Height of the step under a row. */
  y: (row: number) => number;
  pitch: { x: number; z: number };
  cross: { x: number; z: number };
  /** Point a card turns around. */
  hinge: (position: number) => { x: number; y: number; z: number };
}

export function boardMetrics(grid: Grid, riser: number): BoardMetrics {
  const width = grid.cols * PITCH.x + CROSS.x + MARGIN * 2;
  const depth = grid.rows * PITCH.z + CROSS.z + MARGIN * 2;
  const x = (col: number) =>
    (col - (grid.cols - 1) / 2) * PITCH.x + (col < grid.cols / 2 ? -CROSS.x / 2 : CROSS.x / 2);
  const zBack = (row: number) =>
    -depth / 2 + MARGIN + row * PITCH.z + (row >= grid.rows / 2 ? CROSS.z : 0);
  const y = (row: number) => (grid.rows - 1 - row) * riser;
  return {
    width,
    depth,
    x,
    zBack,
    y,
    pitch: PITCH,
    cross: CROSS,
    hinge(position) {
      const { col, row } = cellOf(position, grid);
      return { x: x(col), y: y(row) + HINGE.lift, z: zBack(row) + HINGE.forward };
    },
  };
}

export interface Placement {
  x: number;
  y: number;
  z: number;
}

/** Where both boards stand on the terrace. */
export function placements(layout: BoardLayout): { player: Placement; rival: Placement } {
  if (layout === "landscape")
    return { player: { x: 2.25, y: 0.66, z: -0.35 }, rival: { x: -4.05, y: 1.1, z: -1.75 } };
  if (layout === "portrait")
    return { player: { x: 0, y: 0.66, z: 1.85 }, rival: { x: 0, y: 1.8, z: -6.65 } };
  return { player: { x: 0, y: 0.66, z: 2.6 }, rival: { x: 0, y: 2, z: -6.05 } };
}
