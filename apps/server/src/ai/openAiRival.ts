import { allNamesFor } from "@whox-that/core/characters";
import type { Rival, RivalContext, RivalMove, RivalReply } from "@whox-that/core/rival";
import { answeredQuestions, chatOf, questionsOf, wrongGuesses } from "./history";
import { connect, type ConnectionOptions } from "./openAi";
import { answerPrompt, type Knowledge, LANGUAGE_NAMES, type Level, playPrompt } from "./prompts";
import {
  type AnswerReply,
  answerSchemaFor,
  askSchema,
  type Checks,
  checkSchemaFor,
  type ReviewReply,
  reviewSchemaFor,
} from "./replies";

export interface OpenAiRivalOptions extends Omit<ConnectionOptions, "model"> {
  /** It needs a price in prices.ts. */
  readonly model?: string;
  /** The name of the series of the characters. */
  readonly series: string;
  readonly level?: Level;
}

/** What an answer means. "other" is anything that isn't a yes or a no. */
export type Meaning = "yes" | "no" | "other";

export interface OpenAiRival extends Rival {
  /** Like `answer`, with what the game doesn't use. For the evals. */
  answerWithMeaning(context: RivalContext): Promise<{ readonly reply: RivalReply; readonly meaning: Meaning }>;
}

export const DEFAULT_MODEL = "gpt-6-luna";

/** A rival that thinks with OpenAI. It keeps no state: everything comes from the context. */
export function createOpenAiRival({
  model = DEFAULT_MODEL,
  series,
  level = "names",
  ...connection
}: OpenAiRivalOptions): OpenAiRival {
  const ask = connect({ ...connection, model });
  const knowledge: Knowledge = { series, level };

  async function answerWithMeaning({ view, characters, language, signal }: RivalContext) {
    const own = characters.find(({ id }) => id === view.own.secret);
    if (!own) throw new Error("The rival has no character");
    const reply = await ask<AnswerReply>({
      job: "answer",
      prompt: answerPrompt(knowledge, own),
      game: { language: LANGUAGE_NAMES[language], chat: chatOf(view) },
      schema: answerSchemaFor(view.clarificationsLeft > 0),
      forbidden: allNamesFor(characters)[own.id] ?? [],
      signal,
    });
    if (reply.type !== "answer") return { reply, meaning: "other" } as const;
    return { reply: { type: "answer", text: reply.text }, meaning: reply.meaning } as const;
  }

  async function askOrGuess({ view, characters, language, signal }: RivalContext): Promise<RivalMove> {
    const isUp = (id: string) => view.own.cards.some(({ character, down }) => character === id && !down);
    const possible = characters.filter(({ id }) => isUp(id) && !wrongGuesses(view).includes(id));
    const [last] = possible;
    if (last && possible.length === 1) return { type: "guess", character: last.id };
    return ask({
      job: "playTurn",
      prompt: playPrompt("ask", knowledge, characters),
      game: {
        language: LANGUAGE_NAMES[language],
        questions: questionsOf(view),
        stillPossible: possible.map(({ name }) => name),
      },
      schema: askSchema,
      // The game takes a question with any name as a guess.
      forbidden: Object.values(allNamesFor(characters)).flat(),
      signal,
    });
  }

  async function review(context: RivalContext): Promise<RivalMove> {
    const { view, characters, language, signal } = context;
    const reply = await ask<ReviewReply>({
      job: "playTurn",
      prompt: playPrompt("review", knowledge, characters),
      game: { language: LANGUAGE_NAMES[language], questions: questionsOf(view) },
      schema: reviewSchemaFor(view.phase === "reviewing", characters, answeredQuestions(view)),
      forbidden: Object.values(allNamesFor(characters)).flat(),
      signal,
    });
    return reply.type === "check" ? moveCards(context, reply.checks) : reply;
  }

  async function findMismatches({ view, characters, language, signal }: RivalContext) {
    // The model doesn't receive who it was. It checks all the characters, and only this code looks at that one.
    const theirs = characters.find(({ id }) => id === view.other.secret);
    const answered = answeredQuestions(view);
    if (!theirs || answered.length === 0) return [];
    const { checks } = await ask({
      job: "findMismatches",
      prompt: playPrompt("checkAll", knowledge, characters),
      game: { language: LANGUAGE_NAMES[language], questions: questionsOf(view) },
      schema: checkSchemaFor(characters, answered),
      forbidden: [],
      signal,
    });
    return checks.filter(({ doNotFit }) => doNotFit.includes(theirs.name)).map(({ question }) => question);
  }

  return {
    answerWithMeaning,
    answer: async (context) => (await answerWithMeaning(context)).reply,
    playTurn: (context) => (context.view.phase === "asking" ? askOrGuess(context) : review(context)),
    findMismatches,
  };
}

/** Keeps up the characters that contradict the fewest answers, so one wrong answer doesn't rule out everybody. */
function moveCards({ view, characters }: RivalContext, checks: Checks): RivalMove {
  const possible = characters.filter(({ id }) => !wrongGuesses(view).includes(id));
  const misses = (name: string) => checks.filter(({ doNotFit }) => doNotFit.includes(name)).length;
  const fewest = Math.min(...possible.map(({ name }) => misses(name)));
  const fitting = possible.filter(({ name }) => misses(name) === fewest).map(({ id }) => id);
  const cards = view.own.cards.map(({ character, down }) => ({ character, down, fits: fitting.includes(character) }));
  const [last] = fitting;
  return {
    type: "cards",
    lower: cards.filter(({ down, fits }) => !down && !fits).map(({ character }) => character),
    raise: cards.filter(({ down, fits }) => down && fits).map(({ character }) => character),
    guess: last !== undefined && fitting.length === 1 ? last : null,
  };
}
