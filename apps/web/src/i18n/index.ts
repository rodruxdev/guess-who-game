import i18next, { type i18n } from "i18next";
import { initReactI18next } from "react-i18next";
import type { Language } from "@whox-that/core/shared";
import { en, type Translation } from "./en";
import { es } from "./es";
import { pt } from "./pt";

export { detectLanguage, LANGUAGE_KEY, rememberLanguage } from "./light";
export const TRANSLATIONS: Readonly<Record<Language, Translation>> = { es, pt, en };

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: Translation };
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
