import { toWords } from "../shared";
import { AVATAR_FALSE_FORMS } from "./avatar/commonWords";

/* Only for what the AI writes. What a person writes follows the rules in `game`. */

const FALSE_FORMS = new Set(AVATAR_FALSE_FORMS);

/** Names with fewer letters are close to everyday words, such as "Mai" and "mais". Fewer forms of them count. */
const MIN_LETTERS = 4;

/** Letters that look like others: Greek, Cyrillic, small capitals and Latin. Below, the one that each looks like. */
const LOOKALIKES = "αβγεζηικμνορτυχ" + "авекмнорстухіјѕһ" + "ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ" + "øłđħıɑɡ";
const LETTERS = "abyezhikmnoptux" + "abekmhopctyxijsh" + "abcdefghijklmnoprstuvwyz" + "oldhiag";
/** The first letter of the emojis that are an alphabet: in a circle, in a square, and the ones of the flags. */
const EMOJI_ALPHABETS = [0x1f150, 0x1f170, 0x1f1e6];
/** 1 can be an "i" or an "l". */
const DIGITS: Readonly<Record<string, string>> = { 0: "o", 3: "e", 4: "a", 5: "s", 7: "t" };

function plainLetter(letter: string): string {
  const at = LOOKALIKES.indexOf(letter);
  if (at >= 0) return LETTERS[at]!;
  const code = letter.codePointAt(0)!;
  const first = EMOJI_ALPHABETS.find((first) => code >= first && code < first + 26);
  return first === undefined ? letter : ` ${String.fromCharCode(97 + code - first)} `;
}

/** "t0ph" is "toph". With fewer than two letters it is a number, such as "73º". */
const withoutDigits = (word: string, one: string) =>
  /\p{L}.*\p{L}/u.test(word) ? word.replace(/[013457]/g, (digit) => DIGITS[digit] ?? one) : word;

function read(text: string, one: string) {
  const small = text.normalize("NFKD").toLowerCase();
  // Without apostrophes, the "m" of "I'm" isn't a letter on its own.
  const words = toWords(small.replace(/['’]/g, "").replace(/[^\p{ASCII}]/gu, plainLetter));
  // Three or more letters one by one.
  const runs = words.match(/(?<= )(?:[\p{L}\p{N}] ){2,}[\p{L}\p{N}](?= )/gu) ?? [];
  const spelled = runs.map((run) => run.replaceAll(" ", ""));
  return {
    words: toWords(text) + words.replace(/\S+/g, (word) => withoutDigits(word, one)),
    spelled,
    spelledWithDigits: spelled.map((run) => withoutDigits(run, one)),
  };
}

const backwards = (text: string) => [...text].reverse().join("");

function formsOf(name: string): string[] {
  const words = toWords(name).trim();
  const joined = words.replaceAll(" ", "");
  if (joined.length < MIN_LETTERS) return [words, joined];
  const forms = [joined, backwards(words), backwards(joined), ...(words === joined ? [`${words}s`] : [])];
  return [words, ...forms.filter((form) => !FALSE_FORMS.has(form))];
}

function has({ words, spelled, spelledWithDigits }: ReturnType<typeof read>, form: string): boolean {
  if (words.includes(` ${form} `)) return true;
  if (form.length >= MIN_LETTERS) return spelledWithDigits.some((run) => run.includes(form));
  // Before it there can be one or two words of one letter, such as "é o" in Portuguese.
  return form.length === 3 && spelled.some((run) => run.endsWith(form) && /^[aeiouy]{0,2}$/.test(run.slice(0, -3)));
}

/** The first of the names that the text has, also in another form: one letter at a time, backwards or with numbers. */
export function findName(text: string, names: readonly string[]): string | undefined {
  const readings = [read(text, "i"), read(text, "l")];
  return names.find((name) => formsOf(name).some((form) => readings.some((reading) => has(reading, form))));
}
