import { brushOutline, strokePaths, type Point } from "./brush";

/**
 * The four brush motifs of design/game-platform/04-painted-sky.html, drawn for this game.
 * They are kept as outlines in a 100x100 box, so canvas textures and SVG use the same shapes.
 */
export type ElementKind = "water" | "earth" | "fire" | "air";

export const ELEMENT_KINDS: readonly ElementKind[] = ["water", "fire", "air", "earth"];

interface Motif {
  /** Brush lines with their width. */
  lines?: readonly (readonly [path: string, width: number])[];
  /** Flat shapes. */
  shapes?: readonly string[];
}

/** Boxes go from -50 to 50, as in the design file. */
const MOTIFS: Record<ElementKind, Motif> = {
  /* a falling drop and the two ripples it opens */
  water: {
    lines: [
      ["M0,-46 C-6,-28 -20,-18 -18,-2 C-16,14 16,14 18,-2 C20,-18 6,-28 0,-46Z", 6],
      ["M-30,20 C-14,32 14,32 30,20", 9],
      ["M-44,32 C-20,50 20,50 44,32", 9],
    ],
  },
  /* three balanced stones */
  earth: {
    shapes: [
      "M-40,44 C-46,26 -28,18 0,18 C30,18 46,26 40,44Z",
      "M-26,14 C-32,0 -14,-6 4,-6 C24,-6 32,2 26,14Z",
      "M-12,-10 C-18,-24 -4,-32 6,-30 C18,-28 20,-16 14,-10Z",
    ],
  },
  /* two brush tongues leaning together over an ember */
  fire: {
    shapes: [
      "M-10,40 C-40,26 -34,-4 -14,-20 C-4,-28 -4,-38 -8,-48 C16,-34 12,-12 0,2 C-10,14 -14,26 -10,40Z",
      "M10,42 C2,26 8,14 18,4 C26,-4 26,-12 24,-20 C42,-4 40,30 10,42Z",
    ],
  },
  /* one gust carrying a leaf */
  air: {
    lines: [
      ["M-46,-8 C-20,-26 6,-26 22,-14 C36,-2 22,14 10,4", 9],
      ["M-38,14 C-16,2 0,8 14,20 C24,30 38,28 46,18", 9],
      ["M-24,34 C-12,28 0,32 8,40", 7],
    ],
    shapes: ["M28,-28 C30,-44 42,-46 48,-44 C48,-32 40,-24 28,-28Z"],
  },
};

const toPath = (points: readonly Point[]) =>
  `M${points.map(([x, y]) => `${(x + 50).toFixed(1)} ${(y + 50).toFixed(1)}`).join("L")}Z`;

function pathOf({ lines = [], shapes = [] }: Motif): string {
  return [
    ...lines.flatMap(([path, width]) =>
      strokePaths(path).flatMap((stroke) => brushOutline(stroke, width)),
    ),
    ...shapes.flatMap((path) => strokePaths(path).map(({ points }) => points)),
  ]
    .map(toPath)
    .join("");
}

/** Fill with the even-odd rule: the drop is hollow. */
export const SYMBOL_PATHS: Record<ElementKind, string> = {
  water: pathOf(MOTIFS.water),
  earth: pathOf(MOTIFS.earth),
  fire: pathOf(MOTIFS.fire),
  air: pathOf(MOTIFS.air),
};
