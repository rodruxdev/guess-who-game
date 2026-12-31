import type { Character } from "@whox-that/core/characters";
import { groupsTruth, understandQuestion } from "@whox-that/core/rival/testing";
import { dataOf, promptOf, says, type SentRequest } from "../../src/ai/testing";

const WHAT_THEY_ARE = [
  ...["a woman", "a child", "a teenager", "an adult", "old", "bald", "human", "a firebender", "an earthbender"],
  ...["a waterbender", "a warrior", "a teacher", "a king or a queen", "a soldier"],
  ...["from the Fire Nation", "from the Earth Kingdom", "from the Water Tribe"],
];
const WHAT_THEY_HAVE = [
  ...["brown hair", "black hair", "gray hair", "white hair", "a beard"],
  ...["blue eyes", "gold eyes", "green eyes"],
];
const QUESTIONS = [
  ...WHAT_THEY_ARE.map((what) => `Is your character ${what}?`),
  ...WHAT_THEY_HAVE.map((what) => `Does your character have ${what}?`),
];

interface Game {
  readonly chat?: readonly { readonly does: string; readonly text: string }[];
  readonly questions?: readonly {
    readonly number: number;
    readonly question: string;
    readonly answers: readonly string[];
  }[];
  readonly stillPossible?: readonly string[];
}

/** What our facts say. Null if they don't. */
function truthOf(question: string, character?: Character) {
  const { meaning } = understandQuestion(question, "en");
  return character && meaning.type === "claims" ? groupsTruth(character, meaning.groups) : null;
}

/** A fake OpenAI that knows our facts by heart. It counts a token for every 4 letters, about as the real one. */
export function createExpert(pool: readonly Character[]) {
  const named = (name: string) => pool.find((character) => character.name === name);

  function answer({ chat = [] }: Game, prompt: string) {
    const own = named(/^Your character: ([^(\n]+?)(?: \(|$)/m.exec(prompt)?.[1] ?? "");
    const question = chat.findLast(({ does }) => does === "asks")?.text ?? "";
    const truth = truthOf(question, own);
    if (truth === null) return { type: "dontKnow", text: "I can't answer that. Ask me something else." };
    return truth
      ? { type: "answer", meaning: "yes", text: "Yes, that is right." }
      : { type: "answer", meaning: "no", text: "No, not at all." };
  }

  function ask({ questions = [], stillPossible = [] }: Game) {
    const options = QUESTIONS.filter((text) => !questions.some(({ question }) => question === text)).map((text) => {
      const truths = stillPossible.map((name) => truthOf(text, named(name)));
      const count = (wanted: boolean) => truths.filter((truth) => truth === wanted).length;
      return { text, split: Math.min(count(true), count(false)) };
    });
    return { type: "ask", text: options.sort((a, b) => b.split - a.split)[0]?.text };
  }

  function check({ questions = [] }: Game, prompt: string) {
    const names = namesIn(prompt);
    const checks = questions
      .filter(({ answers }) => answers.length > 0)
      .map(({ number, question, answers }) => {
        const isYes = /^(yes|sí|sim)/i.test(answers.at(-1) ?? "");
        return { question: number, doNotFit: names.filter((name) => truthOf(question, named(name)) === !isYes) };
      });
    return { type: "check", checks };
  }

  return (request: SentRequest) => {
    const game = dataOf(request) as Game;
    const prompt = promptOf(request);
    const reply = game.chat ? answer(game, prompt) : game.stillPossible ? ask(game) : check(game, prompt);
    const tokens = (value: unknown) => Math.ceil(JSON.stringify(value).length / 4);
    return says({ reply }, { input: tokens([request.input, request.text]), output: tokens(reply) });
  };
}

/** The 24 of the prompt. The other lists of the prompt start with a quoted word or a longer sentence. */
export function namesIn(prompt: string) {
  const list = prompt.slice(prompt.indexOf("The 24 characters:"));
  return [...list.matchAll(/^- ([^(\n]+?)(?: \(.*)?$/gm)].map(([, name]) => name!);
}
