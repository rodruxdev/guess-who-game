import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n, detectLanguage, LANGUAGE_KEY, rememberLanguage, TRANSLATIONS } from "./index";

/** "home.pitch" → its text. */
function flatten(texts: object, path = ""): Map<string, string> {
  return new Map(
    Object.entries(texts).flatMap(([key, value]: [string, unknown]) =>
      typeof value === "string"
        ? [[path + key, value] as const]
        : [...flatten(value as object, `${path}${key}.`)],
    ),
  );
}
const holes = (text = "") => (text.match(/{{\w+}}/g) ?? []).sort();

describe("texts", () => {
  const english = flatten(TRANSLATIONS.en);

  it.each(["es", "pt"] as const)("%s has the same keys and parameters as English", (language) => {
    const texts = flatten(TRANSLATIONS[language]);
    expect([...texts.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, text] of texts) {
      expect(text.trim(), key).not.toBe("");
      expect(holes(text), key).toEqual(holes(english.get(key)));
    }
  });

  it.each(["es", "pt", "en"] as const)("%s takes every number from the rules", (language) => {
    const texts = flatten(TRANSLATIONS[language]);
    // An example of a code, not a number of the rules.
    texts.delete("home.codePlaceholder");
    for (const [key, text] of texts) expect(text, key).not.toMatch(/\d/);
  });

  it("uses the plural of each language", () => {
    expect(createI18n("es").t("chat.lowered", { count: 1 })).toBe("El rival bajó 1 carta.");
    expect(createI18n("pt").t("chat.lowered", { count: 3 })).toBe("O rival abaixou 3 cartas.");
  });
});

describe("the first language", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it.each([
    [["pt-BR", "en"], "pt"],
    [["fr", "es-MX"], "es"],
    [["fr"], "en"],
  ])("for a browser with %s is %s", (languages, expected) => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(languages);
    expect(detectLanguage()).toBe(expected);
  });

  it("is remembered with the name of the game", () => {
    rememberLanguage("pt");
    expect({ ...localStorage }).toEqual({ "whox-that.language": "pt" });
  });

  it("is the remembered one if there is one", () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["pt-BR"]);
    rememberLanguage("es");
    expect(detectLanguage()).toBe("es");
    localStorage.setItem(LANGUAGE_KEY, "xx");
    expect(detectLanguage()).toBe("pt");
  });
});
