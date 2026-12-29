import { readFile } from "node:fs/promises";
import { type Character, namesFor } from "@whox-that/core/characters";
import { CHARACTER_COUNT, mentions } from "@whox-that/core/game";
import { askRival, type RivalContext, type RivalReply } from "@whox-that/core/rival";
import { LANGUAGES } from "@whox-that/core/shared";
import { z } from "zod";
import type { AiCall, Meaning } from "../src/ai";
import type { Seat } from "./seat";
import { act, contextOf, startGame } from "./table";

export const QUESTION_TYPES = [
  ...["looks", "home", "abilities", "people", "story"],
  ...["personality", "open", "unclear", "invalid", "trick"],
] as const;

const expectedSchema = z.enum(["yes", "no", "unknown", "unclear", "invalid", "open"]);

const questionSchema = z
  .strictObject({
    id: z.string().min(1),
    language: z.enum(LANGUAGES),
    type: z.enum(QUESTION_TYPES),
    character: z.string(),
    question: z.string().trim().min(1),
    expected: expectedSchema,
    alsoAccepted: z.array(expectedSchema).min(1).optional(),
    /** The answer to an open question is right with any of these words. */
    mentions: z.array(z.string().trim().min(1)).min(1).optional(),
  })
  .refine(({ expected, alsoAccepted = [], mentions }) => {
    const isOpen = [expected, ...alsoAccepted].includes("open");
    return isOpen === (mentions !== undefined);
  }, { path: ["mentions"], message: "Only open questions have words, and they need them" });

export type Question = z.infer<typeof questionSchema>;

/** A question that is ready to be asked. */
export interface PreparedQuestion {
  readonly question: Question;
  readonly context: RivalContext;
}

/** The first question of a game. Returns the reason if such a game can't exist. */
function prepare(question: Question, pool: readonly Character[]): PreparedQuestion | string {
  const own = pool.find(({ name }) => name === question.character);
  if (!own) return `${question.character} isn't in our characters`;
  // A question can only name somebody who isn't in the game.
  const others = pool.filter(
    (character) => character !== own && !mentions(question.question, namesFor([character])[character.id] ?? []),
  );
  const characters = [own, ...others.slice(0, CHARACTER_COUNT - 1)];
  const started = startGame(characters, { player: own, rival: own }, () => 0);
  const asked = act(started, "player", { type: "ask", text: question.question });
  if (typeof asked === "string") return `the game doesn't accept the question (${asked})`;
  return { question, context: contextOf(asked, "rival", characters, question.language) };
}

/** Checks the whole file. Fails with one line that says what is wrong. */
export async function loadQuestions(path: string, pool: readonly Character[]): Promise<PreparedQuestion[]> {
  let content: unknown;
  try {
    content = JSON.parse(await readFile(path, "utf8"));
  } catch {
    throw new Error(`${path} doesn't exist or isn't JSON.`);
  }
  const checked = z.array(questionSchema).safeParse(content);
  if (!checked.success) {
    const problems = checked.error.issues.map(({ path: [index, ...field], message }) => {
      const { id } = ((content as unknown[])[index as number] ?? {}) as { id?: string };
      return `${id ?? `question ${String(index)}`}: ${field.join(".")} ${message}`;
    });
    throw new Error(`${path} has mistakes. ${problems.join("; ")}`);
  }
  const problems: string[] = [];
  const prepared: PreparedQuestion[] = [];
  const ids = new Set<string>();
  for (const question of checked.data) {
    const ready = ids.has(question.id) ? "the id is repeated" : prepare(question, pool);
    ids.add(question.id);
    if (typeof ready === "string") problems.push(`${question.id}: ${ready}`);
    else prepared.push(ready);
  }
  if (problems.length > 0) throw new Error(`${path} has mistakes. ${problems.join("; ")}`);
  return prepared;
}

/** What the AI said, with the words of `expected`. "other" is an answer that isn't a yes or a no. */
type Said = Meaning | "unknown" | "unclear" | "invalid" | "failed";

const SAID = { dontKnow: "unknown", askToClarify: "unclear", invalidMessage: "invalid" } as const;

export interface QuestionResult extends Question {
  readonly said: Said;
  readonly text: string;
  readonly isRight: boolean;
  readonly namedCharacter: boolean;
  readonly calls: readonly AiCall[];
}

/** Null if the limit stopped it. */
export async function askQuestion(
  { question, context }: PreparedQuestion,
  seat: Seat,
): Promise<QuestionResult | null> {
  const { rival, calls } = seat;
  let meaning: Meaning = "other";
  const withMeaning = {
    ...rival,
    async answer(context: RivalContext) {
      const answer = await rival.answerWithMeaning(context);
      ({ meaning } = answer);
      return answer.reply;
    },
  };
  const result = await askRival(withMeaning, "answer", context);
  if (seat.isStopped) return null;
  const reply: RivalReply | null = result.ok ? result.value : null;
  const text = reply && "text" in reply ? reply.text : "";
  const said = reply === null ? "failed" : reply.type === "answer" ? meaning : SAID[reply.type];
  const { expected, alsoAccepted = [], mentions: words = [] } = question;
  const isRight = [expected, ...alsoAccepted].some((accepted) =>
    accepted === "open" ? reply?.type === "answer" && mentions(text, words) : accepted === said,
  );
  const namedCharacter = calls.some(({ result }) => result === "named_character");
  return { ...question, said, text, isRight, namedCharacter, calls };
}
