import { detectLanguage } from "../i18n";
import type { Language } from "../shared";

/** For the pages outside the game, which must work even if something else doesn't. */
export function safeLanguage(): Language {
  try {
    return detectLanguage();
  } catch {
    return "en";
  }
}
