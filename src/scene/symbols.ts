/**
 * The four element symbols, drawn for this game as flat shapes in a 100x100 box.
 * The same paths are used on canvas textures and in SVG.
 */
export type ElementKind = "water" | "earth" | "fire" | "air";

export const ELEMENT_KINDS: readonly ElementKind[] = ["water", "fire", "air", "earth"];

export const SYMBOL_PATHS: Record<ElementKind, string> = {
  /* A bead above three ribbons of water, each shorter than the one before. */
  water:
    "M50 8 a10 10 0 1 0 .01 0Z M8 48 Q18.5 32 29 43 T50 43 T71 43 T92 38 V51 Q81.5 66 71 55 T50 55 T29 55 T8 61Z M24 71 Q32.5 59 41 67 T58 67 T76 63 V75 Q67 87 58 78 T41 78 T24 83Z",
  /* Two bricks with a seedling between them. */
  earth:
    "M16 60 H47 V83 H16Z M53 60 H84 V83 H53Z M48 53 C30 53 22 40 22 28 C40 28 48 38 48 53Z M52 53 C52 34 62 20 80 18 C80 38 70 53 52 53Z",
  /* A cut ember with a hollow heart and two sparks. */
  fire:
    "M50 8 L71 46 L50 90 L29 46Z M50 42 L59 57 L50 75 L41 57Z M17 48 L25 60 L17 73 L9 60Z M83 48 L91 60 L83 73 L75 60Z",
  /* Three sails that fill from the same wind. */
  air: "M14 72 C6 50 12 28 34 12 C30 34 25 52 14 72Z M21 80 C22 46 42 22 80 14 C62 32 46 54 21 80Z M30 87 C44 64 64 50 92 48 C76 64 56 80 30 87Z",
};
