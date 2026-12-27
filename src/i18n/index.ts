import i18next, { type i18n } from "i18next";
import { initReactI18next } from "react-i18next";
import type { Language } from "../rival";
import { en, type Translation } from "./en";
import { es } from "./es";
import { pt } from "./pt";

export const TRANSLATIONS: Readonly<Record<Language, Translation>> = { es, pt, en };
export const LANGUAGES: readonly Language[] = ["es", "pt", "en"];
export const LANGUAGE_KEY = "guess-who-game.language";

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: Translation };
  }
}

const isLanguage = (value: string | null): value is Language =>
  LANGUAGES.some((language) => language === value);

/** The remembered language, or else the first one of the browser that we have. */
export function detectLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (isLanguage(saved)) return saved;
  } catch {
    // Storage can be blocked. The browser's languages still work.
  }
  const wanted = navigator.languages.map((tag) => tag.toLowerCase().split("-")[0] ?? "");
  return wanted.find(isLanguage) ?? "en";
}

export function rememberLanguage(language: Language): void {
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // It is asked again on the next visit.
  }
}

/** One instance per app, so tests don't share a language. */
export function createI18n(language: Language): i18n {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    lng: language,
    fallbackLng: "en",
    resources: { es: { translation: es }, pt: { translation: pt }, en: { translation: en } },
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return instance;
}
