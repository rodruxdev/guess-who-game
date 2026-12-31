import { LANGUAGES, QUESTION_CODES, questionText } from "@whox-that/core/shared";
import { describe, expect, it } from "vitest";
import { hasContactDetails } from "./contactDetails";

describe("a normal text passes", () => {
  it.each([
    "Does your character control the 4 elements?",
    "Is your character 112 years old?",
    "Did they live 1,000 years ago, or 10,000?",
    "Is it one of the first 3... or 4... characters?",
    "Were they born on 12/10/1998?",
    "Awww... is it a cute one?",
    "Is she/he a bender and/or a king?",
    "Yes.She has long hair",
    "Do they wear a dot-com T-shirt? :/",
    "I'd say 50% yes (maybe 60%) + a bit more",
    "¿Tiene más de 100 años?",
    "¿Vivió hace 1.000 años?",
    "¿Pelearon en el año 100 a.C. o en el 99 d.C.?",
    "¿Es amig@ de tod@s l@s chic@s?",
    "Sí/no, no sé...¿puedes preguntar otra cosa?",
    "¿Pesa 1.000.000 kg?",
    "Ele tem mais de 100 anos?",
    "Ela viveu há 1.000 anos, com os 4 irmãos?",
    "Seu personagem é careca...com barba?",
    "Tem 2 olhos, 2 braços e 10 dedos?",
    "É amigo de tod@s?",
  ])("%s", (text) => {
    expect(hasContactDetails(text)).toBe(false);
  });

  it("also every question between friends", () => {
    const texts = LANGUAGES.flatMap((language) => QUESTION_CODES.map((code) => questionText(code, language)));
    expect(texts.length).toBeGreaterThan(100);
    expect(texts.filter(hasContactDetails)).toEqual([]);
  });
});

describe("a text doesn't pass with", () => {
  it.each([
    ["an email", "Write to ana@example.com"],
    ["an email", "mi correo es Ana.Perez+juego@correo.example.mx, ¿y el tuyo?"],
    ["an email", "meu e-mail:ana_1@exemplo.com.br"],
    ["an email", "ana @ gmail.com"],
    ["a phone number", "Call me: 5512345678"],
    ["a phone number", "Is it 12345678?"],
    ["a phone number", "llámame al +52 (55) 1234-5678"],
    ["a phone number", "mi cel es 55.12.34.56.78 ok"],
    ["a phone number", "me liga no (11) 9 8765-4321"],
    ["a phone number", "5 5 1 2 3 4 5 6"],
    ["what looks like a phone number", "Did they live in 1900-1950?"],
    ["a link", "Look at https://example.org/ana"],
    ["a link", "mira WWW.ejemplo.mx"],
    ["a link", "entra no youtube.com e procura"],
    ["a link", "join discord.gg/abc123"],
    ["a link", "wa.me/5511987654321"],
    ["a name of a social network", "Follow @ana_1"],
    ["a name of a social network", "sígueme:@Ana"],
    ["a name of a social network", "me segue lá no insta (@ana.silva)"],
    ["a name of a social network", "@s0fi"],
  ])("%s: %s", (_what, text) => {
    expect(hasContactDetails(text)).toBe(true);
  });
});

it("is fast, also with a long text of the worst kind", () => {
  const long = (part: string) => part.repeat(500).slice(0, 500);
  // Each one almost has a match, many times.
  const worst = ["1 ", "1234567a", `1${" ".repeat(70)}`, "1 (+.-) ", "@", "a@s ", "@s", "www", "a.", "a.bc", "a.bc.", ":/", "a"];
  const start = performance.now();
  for (const part of worst) {
    for (const end of ["", "!", "/"]) hasContactDetails(long(part) + end);
  }
  expect(performance.now() - start).toBeLessThan(50);
});
