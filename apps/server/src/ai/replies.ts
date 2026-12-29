import type { Character } from "@whox-that/core/characters";
import type { QuestionEntry } from "@whox-that/core/game";
import { z } from "zod";

/* What the model can return. OpenAI makes it follow these schemas. */

/** The same limit as `askRival`. */
const text = z.string().min(1).max(300);

const answer = z.strictObject({ type: z.literal("answer"), meaning: z.enum(["yes", "no", "other"]), text });
const dontKnow = z.strictObject({ type: z.literal("dontKnow"), text });
const askToClarify = z.strictObject({ type: z.literal("askToClarify"), text });
const invalidMessage = z.strictObject({ type: z.literal("invalidMessage") });

const answerSchema = z.strictObject({ reply: z.union([answer, dontKnow, askToClarify, invalidMessage]) });
const answerWithoutClarifying = z.strictObject({ reply: z.union([answer, dontKnow, invalidMessage]) });

export type AnswerReply = z.infer<typeof answerSchema>["reply"];

export const answerSchemaFor = (canAskToClarify: boolean): z.ZodType<{ reply: AnswerReply }> =>
  canAskToClarify ? answerSchema : answerWithoutClarifying;

export const askSchema = z.strictObject({ reply: z.strictObject({ type: z.literal("ask"), text }) });

const requestBetter = z.strictObject({ type: z.literal("requestBetter"), text });
const notAnAnswer = z.strictObject({ type: z.literal("notAnAnswer"), as: z.enum(["dontKnow", "invalidMessage"]) });

/** Which characters each answer rules out. */
function checkFor(characters: readonly Character[], answered: readonly QuestionEntry[]) {
  // OpenAI doesn't see these two conditions, so its schema is the same in every game.
  const name = z.string().refine((name) => characters.some((character) => character.name === name));
  const checks = z
    .array(z.strictObject({ question: z.number().int(), doNotFit: z.array(name) }))
    .refine(
      (checks) =>
        checks.length === answered.length && answered.every(({ id }) => checks.some(({ question }) => question === id)),
      "Every question that has answers goes once",
    );
  return z.strictObject({ type: z.literal("check"), checks });
}

type CheckReply = z.infer<ReturnType<typeof checkFor>>;
export type Checks = CheckReply["checks"];
export type ReviewReply = CheckReply | z.infer<typeof requestBetter> | z.infer<typeof notAnAnswer>;

export const checkSchemaFor = (...game: Parameters<typeof checkFor>) => z.strictObject({ reply: checkFor(...game) });

export function reviewSchemaFor(
  canRequestBetter: boolean,
  ...game: Parameters<typeof checkFor>
): z.ZodType<{ reply: ReviewReply }> {
  const check = checkFor(...game);
  return z.strictObject({
    reply: canRequestBetter ? z.union([check, requestBetter, notAnAnswer]) : z.union([check, notAnAnswer]),
  });
}
