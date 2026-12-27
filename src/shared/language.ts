/** The languages of the game, in the order of the menu. */
export const LANGUAGES = ["es", "pt", "en"] as const;

export type Language = (typeof LANGUAGES)[number];
