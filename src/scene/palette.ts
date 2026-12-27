import type { ElementKind } from "./symbols";

/** Illustration colors, derived from the scene tokens in design/system.md. */
export const INK = "#3d302b";
export const CREAM = "#f6ecd2";
export const MAT = "#efe3c6";
export const MAT_GROUND = "#ddcfae";
export const PLAYER_BLUE = "#0c45ad";
export const RIVAL_ORANGE = "#ff702e";
/** Marks whose turn it is, on either board. The owner asked for no blue border. */
export const TURN_CLOTH = "#d9a441";

export const ELEMENT_COLORS: Record<ElementKind, { surface: string; slot: string }> = {
  water: { surface: "#5c7f9c", slot: "#456580" },
  fire: { surface: "#b0644a", slot: "#8f4c38" },
  air: { surface: "#c99f50", slot: "#a37c38" },
  earth: { surface: "#6b8a6c", slot: "#517053" },
};

export const PLAYER_WOOD = { frame: "#c2935f", step: "#c79d6b", base: "#a67a4c", trim: "#e0c591" };
export const RIVAL_WOOD = { frame: "#7d553c", step: "#805a42", base: "#5f4233", trim: "#a98257" };

export const STONE = {
  light: "#dacdb0",
  mid: "#c0b192",
  dark: "#a3947a",
  rock: "#a08f83",
  rockDark: "#85747a",
};
