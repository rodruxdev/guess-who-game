import type { Language } from "./language";

type InEachLanguage = Readonly<Record<Language, string>>;

/**
 * How two friends call each other. Nobody writes a name, so nobody can be rude with it.
 *
 * They are animals that aren't an insult or a joke about a body in any of the three languages. Many are: ask
 * somebody from Latin America and somebody from Brazil before adding one.
 */
const NAMES = {
  axolotl: { es: "Ajolote", pt: "Axolote", en: "Axolotl" },
  dolphin: { es: "Delfín", pt: "Golfinho", en: "Dolphin" },
  eagle: { es: "Águila", pt: "Águia", en: "Eagle" },
  firefly: { es: "Luciérnaga", pt: "Vaga-lume", en: "Firefly" },
  jaguar: { es: "Jaguar", pt: "Jaguar", en: "Jaguar" },
  kangaroo: { es: "Canguro", pt: "Canguru", en: "Kangaroo" },
  koala: { es: "Koala", pt: "Coala", en: "Koala" },
  kraken: { es: "Kraken", pt: "Kraken", en: "Kraken" },
  leopard: { es: "Leopardo", pt: "Leopardo", en: "Leopard" },
  lion: { es: "León", pt: "Leão", en: "Lion" },
  lynx: { es: "Lince", pt: "Lince", en: "Lynx" },
  meerkat: { es: "Suricata", pt: "Suricato", en: "Meerkat" },
  narwhal: { es: "Narval", pt: "Narval", en: "Narwhal" },
  nightingale: { es: "Ruiseñor", pt: "Rouxinol", en: "Nightingale" },
  panda: { es: "Panda", pt: "Panda", en: "Panda" },
  pegasus: { es: "Pegaso", pt: "Pégaso", en: "Pegasus" },
  pelican: { es: "Pelícano", pt: "Pelicano", en: "Pelican" },
  penguin: { es: "Pingüino", pt: "Pinguim", en: "Penguin" },
  phoenix: { es: "Fénix", pt: "Fênix", en: "Phoenix" },
  platypus: { es: "Ornitorrinco", pt: "Ornitorrinco", en: "Platypus" },
  quetzal: { es: "Quetzal", pt: "Quetzal", en: "Quetzal" },
  squirrel: { es: "Ardilla", pt: "Esquilo", en: "Squirrel" },
  swan: { es: "Cisne", pt: "Cisne", en: "Swan" },
  unicorn: { es: "Unicornio", pt: "Unicórnio", en: "Unicorn" },
} as const satisfies Readonly<Record<string, InEachLanguage>>;

export type Nickname = keyof typeof NAMES;

/** Their codes. */
export const NICKNAMES = Object.keys(NAMES) as readonly Nickname[];

/** With a capital letter, so it also works as a name inside a sentence. */
export const nicknameText = (code: Nickname, language: Language): string => NAMES[code][language];
