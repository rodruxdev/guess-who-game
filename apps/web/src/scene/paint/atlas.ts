import { ELEMENT_KINDS, type ElementKind } from "../symbols/symbols";

/** One texture holds everything that carries a motif: card backs, places, bands and discs. */
export const ATLAS_SIZE = 1024;

const CELLS = {
  back: { y: 0, width: 256, height: 340, columns: 4 },
  slot: { y: 342, width: 256, height: 340, columns: 4 },
  band: { y: 684, width: 480, height: 104, columns: 2 },
  disc: { y: 900, width: 122, height: 122, columns: 4 },
  medal: { y: 900, width: 122, height: 122, columns: 1 },
} as const;
export type AtlasCell = keyof typeof CELLS;

/** The three motifs of a band. Portrait boards show only the first two. */
export const BAND_MOTIFS = 3;

/** Place of a cell on the canvas. Only the medal needs no element. */
export function atlasCell(cell: AtlasCell, kind?: ElementKind) {
  const { y, width, height, columns } = CELLS[cell];
  const index = kind ? ELEMENT_KINDS.indexOf(kind) : 0;
  const pitch = cell === "disc" ? 128 : cell === "band" ? 512 : 256;
  return {
    x: cell === "medal" ? 512 : (index % columns) * pitch,
    y: y + Math.floor(index / columns) * 108,
    width,
    height,
  };
}

/** Corners of an atlas cell as texture coordinates. */
export function atlasUv(cell: AtlasCell, kind?: ElementKind) {
  const { x, y, width, height } = atlasCell(cell, kind);
  const inset = 3;
  return {
    left: (x + inset) / ATLAS_SIZE,
    right: (x + width - inset) / ATLAS_SIZE,
    top: 1 - (y + inset) / ATLAS_SIZE,
    bottom: 1 - (y + height - inset) / ATLAS_SIZE,
  };
}
