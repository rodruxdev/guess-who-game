import type { Language } from "./language";

/** Spanish and Portuguese: a whole predicate ("tiene barba"). English: its verb and the rest. */
export interface Predicate {
  readonly es: string;
  readonly pt: string;
  readonly en: readonly [verb: "is" | "has" | "wears" | "can", rest: string];
}

const withVerb =
  (verb: Predicate["en"][0]) =>
  (es: string, pt: string, rest: string): Predicate => ({ es, pt, en: [verb, rest] });

export const is = withVerb("is");
export const has = withVerb("has");
export const wears = withVerb("wears");
export const can = withVerb("can");

/** Spanish and then Portuguese, each one for the hair and for the eyes. */
const COLORS = {
  black: ["negro", "negros", "preto", "pretos"],
  brown: ["castaño", "castaños", "castanho", "castanhos"],
  gray: ["gris", "grises", "cinza", "cinzas"],
  white: ["blanco", "blancos", "branco", "brancos"],
  blond: ["rubio", "rubios", "loiro", "loiros"],
  red: ["rojo", "rojos", "ruivo", "vermelhos"],
  blue: ["azul", "azules", "azul", "azuis"],
  gold: ["dorado", "dorados", "dourado", "dourados"],
  green: ["verde", "verdes", "verde", "verdes"],
} as const;

export type Color = keyof typeof COLORS;

export function hairOf(color: Color): Predicate {
  const [es, , pt] = COLORS[color];
  return has(`tiene el pelo ${es}`, `tem cabelo ${pt}`, `${color} hair`);
}

export function eyesOf(color: Color): Predicate {
  const [, es, , pt] = COLORS[color];
  return has(`tiene los ojos ${es}`, `tem olhos ${pt}`, `${color} eyes`);
}

export function questionAbout(say: Predicate, language: Language): string {
  if (language === "es") return `¿Tu personaje ${say.es}?`;
  if (language === "pt") return `Seu personagem ${say.pt}?`;
  const [verb, rest] = say.en;
  if (verb === "has") return `Does your character have ${rest}?`;
  if (verb === "wears") return `Does your character wear ${rest}?`;
  return `${verb === "is" ? "Is" : "Can"} your character ${rest}?`;
}
