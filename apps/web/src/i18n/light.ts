/** The language of the person, without the texts of the game. A page that isn't the game only needs this. */
import { type Language, LANGUAGES } from "@whox-that/core/shared";

export const LANGUAGE_KEY = "whox-that.language";

/** Each language calls itself this. */
export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = { es: "Español", pt: "Português", en: "English" };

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
