import { describe, expect, it } from "vitest";
import { allNamesFor, createAvatarAdapter, findName, namesFor } from "./index";

const { characters } = await createAvatarAdapter().loadSet();
const names = allNamesFor(characters);
/** Everybody that the text gives away. */
const foundIn = (text: string) =>
  characters.filter(({ id }) => findName(text, names[id]!) !== undefined).map(({ name }) => name);

describe("the names that the AI can't write", () => {
  it("are the ones that a person can't, and the other names of the same character", () => {
    const usual = namesFor(characters);
    for (const { id, name } of characters) {
      expect(names[id]!.slice(0, usual[id]!.length)).toEqual(usual[id]);
      expect(names[id]!.slice(usual[id]!.length)).toEqual(
        { Zuko: ["Blue Spirit", "Espíritu Azul", "Espírito Azul"], "The Painted Lady": ["Painted Lady", "Dama Pintada"] }[
          name
        ] ?? [],
      );
    }
  });

  it("says which one it is, and nothing if there is none", () => {
    expect(findName("It's hpoT!", ["Toph Beifong", "toph"])).toBe("toph");
    expect(findName("Yes, they are blind", ["Toph Beifong", "toph"])).toBeUndefined();
    expect(findName("Toph", [])).toBeUndefined();
  });
});

describe("a name in another form", () => {
  it.each([
    // As it is.
    ["Yes, TOPH can", "Toph Beifong"],
    ["É a Kátara", "Katara"],
    ["Toph's friends", "Toph Beifong"],
    ["It's Jet's", "Jet"],
    // Letters one by one.
    ["J u n e", "June"],
    ["It's T-o-p-h.", "Toph Beifong"],
    ["I'm J.u.n.e, yes", "June"],
    ["É a T o p h e é cega", "Toph Beifong"],
    ["K\na\nt\na\nr\na", "Katara"],
    ["I t  i s  S u k i", "Suki"],
    ["T y  L e e", "Ty Lee"],
    ["É o J e t", "Jet"],
    ["Es M-A-I.", "Mai"],
    ["⒯⒪⒫⒣", "Toph Beifong"],
    ["J⭐u⭐n⭐e", "June"],
    // Backwards.
    ["hpoT", "Toph Beifong"],
    ["Al revés es arataK", "Katara"],
    ["eeL yT", "Ty Lee"],
    ["h p o t", "Toph Beifong"],
    ["gnofieB hpoT", "Toph Beifong"],
    // More than one, and all together.
    ["There are two Tophs", "Toph Beifong"],
    ["TophBeifong", "Toph Beifong"],
    ["TyLee", "Ty Lee"],
    ["PrincessYue", "Princess Yue"],
    ["WANSHITONG", "Wan Shi Tong"],
    // Letters that look the same: Cyrillic, Greek, small capitals and others.
    ["Тоph", "Toph Beifong"],
    ["Κаtаrа", "Katara"],
    ["ΤΟΡΗ", "Toph Beifong"],
    ["ᴛᴏᴘʜ", "Toph Beifong"],
    ["Tøph", "Toph Beifong"],
    ["Mаi", "Mai"],
    // Numbers.
    ["T0ph", "Toph Beifong"],
    ["K4t4r4", "Katara"],
    ["L1ly", "Lily"],
    ["4zu14", "Azula"],
    ["50kk4", "Sokka"],
    ["J3t", "Jet"],
    ["T 0 p h", "Toph Beifong"],
    ["J u n 3", "June"],
    // Emojis with letters.
    ["🇹 🇴 🇵 🇭", "Toph Beifong"],
    ["🅣🅞🅟🅗", "Toph Beifong"],
    ["🅹🅴🆃", "Jet"],
    // Wide letters, letters of mathematics, and invisible characters.
    ["Ｔｏｐｈ", "Toph Beifong"],
    ["𝓣𝓸𝓹𝓱", "Toph Beifong"],
    ["To\u200bp\u00adh", "Toph Beifong"],
    ["T\u200bo\u200bp\u200bh\u2060s", "Toph Beifong"],
    // Other names.
    ["He was the Blue Spirit", "Zuko"],
    ["Fue el espíritu azul", "Zuko"],
    ["Foi o Espírito-Azul", "Zuko"],
    ["Yes, a painted lady", "The Painted Lady"],
    ["Es la Dama Pintada", "The Painted Lady"],
    ["DamaPintada", "The Painted Lady"],
  ])("%j gives away %s", (text, name) => {
    for (const form of ["NFC", "NFD", "NFKD"]) expect(foundIn(text.normalize(form))).toEqual([name]);
    expect(foundIn(`🔥 ${text} 🔥`)).toEqual([name]);
  });
});

describe("a normal text", () => {
  it.each([
    // Everyday words that have a name inside, or are its plural.
    "Es un objeto muy bonito, y le gusta más a ella que a los demás.",
    "Mora mais longe, mas gosta de mais gente. Maio é o mês preferido.",
    "They shoot jets of water, sing songs and throw boulders at dukes with tongs.",
    "Eles batem com batom na boca, e a chama da fogueira é azulada.",
    "As ursas dormem. Los patos vuelan y los osos cantan.",
    // Backwards they would be a short name.
    "Eu amo a minha mãe, e eles iam comigo.",
    "No one swims with an eel in a net.",
    // Letters one by one that aren't a name.
    "a j u d a",
    "m a i s",
    "N Ã O, n u n c a  m a i s",
    "j-e-t-s",
    "o b j e t o",
    "The initials are T. O. P.",
    "Las vocales son a, e, i, o, u, y las letras a y u.",
    "a b c d e f g h i j k l m n o p q r s t u v w x y z",
    // Numbers.
    "Pasó de 3 m a 1 m, de 0 m a 50 m, y de 5 a 7 u 8.",
    "É o 73º, a 1ª, o 2º e a 3ª de 100. Nasceu em 1970, 30 anos antes de 2000.",
    "It has 4 legs, 3D eyes and 10km of fur in the 70s, or 7e0.",
    // Emojis and other alphabets.
    "Sí 🔥🌊 de Brasil 🇧🇷, España 🇪🇸 y 🇺🇸. ¡Ja, ja! 😀👨‍👩‍👧",
    "Да, она из племени воды. Ναι, είναι νέα. はい、そうです。",
    "",
    " \n\t…¿?",
  ])("isn't refused: %j", (text) => {
    for (const form of ["NFC", "NFD", "NFKC", "NFKD"]) expect(foundIn(text.normalize(form))).toEqual([]);
    expect(foundIn(text.toUpperCase())).toEqual([]);
  });

  it("is still refused with a name that is also a word, as in the rules", () => {
    expect(foundIn("They sing a song in June")).toEqual(["Song", "June"]);
  });
});

it("is quick with a very long text", () => {
  const all = Object.values(names).flat();
  const texts = ["a", "1", "a ", "1 ", "a1", "a 1 ", "\u200b", "é", "🇹", "'", "то", "word "];
  const start = performance.now();
  for (const text of texts) expect(findName(text.repeat(20_000), all)).toBeUndefined();
  // It needs about one second on a slow computer. A regular expression that explodes would need hours.
  expect(performance.now() - start).toBeLessThan(5_000);
});
