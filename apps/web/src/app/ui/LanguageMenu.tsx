import { type Language, LANGUAGES } from "@whox-that/core/shared";
import { LANGUAGE_NAMES } from "../../i18n/light";

interface Props {
  /** For a screen reader, what these buttons are for. */
  name: string;
  language: Language;
  onLanguage: (language: Language) => void;
}

export const LanguageMenu = ({ name, language, onLanguage }: Props) => (
  <div role="group" aria-label={name} className="-ml-3 flex">
    {LANGUAGES.map((option) => (
      <button
        key={option}
        type="button"
        lang={option}
        // Starts with the text that is shown, so saying it also works with voice control.
        aria-label={`${option}, ${LANGUAGE_NAMES[option]}`}
        aria-pressed={option === language}
        onClick={() => onLanguage(option)}
        className="min-h-11 min-w-11 border-b-3 border-transparent text-muted uppercase hover:text-ink aria-pressed:border-orange aria-pressed:text-ink"
      >
        {option}
      </button>
    ))}
  </div>
);
