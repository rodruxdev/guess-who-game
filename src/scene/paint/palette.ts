import type { ElementKind } from "../symbols/symbols";

/** Illustration colors, derived from the scene tokens in design/system.md. */
export const INK = "#3d302b";
export const CREAM = "#f6ead0";
export const MAT = "#efe3c6";
export const MAT_GROUND = "#ddcfae";
export const PLAYER_BLUE = "#0c45ad";
export const RIVAL_ORANGE = "#ff702e";
/** Marks whose turn it is, on either board. The owner asked for no blue border. */
export const TURN_CLOTH = "#d9a441";
/** The mist at the bottom of the painting. The sky and its nearest layers end in it. */
export const MIST = "#dfe0cd";

export const ELEMENT_COLORS: Record<ElementKind, { surface: string; slot: string }> = {
  water: { surface: "#5c7f9c", slot: "#456580" },
  fire: { surface: "#b0644a", slot: "#8f4c38" },
  air: { surface: "#c99f50", slot: "#a37c38" },
  earth: { surface: "#6b8a6c", slot: "#517053" },
};

export const PLAYER_WOOD = { frame: "#b98d5d", step: "#c79d6b", base: "#a67a4c", trim: "#dcc08d" };
export const RIVAL_WOOD = { frame: "#7d553c", step: "#805a42", base: "#664737", trim: "#a98257" };

export const STONE = {
  light: "#cfc3a6",
  mid: "#b7aa8e",
  dark: "#8f8169",
  rock: "#a99a80",
  ochre: "#b08a4a",
};

/** What lies in the bowl of each pillar. */
export const BOWL_COLORS: Record<ElementKind, string> = {
  water: "#8fb2bd",
  fire: "#5a3b30",
  earth: "#8a7656",
  air: "#e2d6b4",
};
