import { otherSide, type Side } from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";
import type { Language } from "@whox-that/core/shared";
import { z } from "zod";
import { encrypt } from "./encryption";
import type { Report, ReportReason } from "./entries";

/** The last ones are enough to understand what happened. */
const MAX_MESSAGES = 100;

const friendSchema = z.strictObject({
  /** The nickname of the reported person, or null. */
  name: z.string().nullable(),
  /** What they wrote, in order. */
  messages: z.array(z.string()),
});
const answerSchema = z.strictObject({
  /** The name of the rival's character. Without it, nobody could say if the answer is wrong. */
  character: z.string(),
  question: z.string(),
  answer: z.string(),
});
/** The text of a report, before it is encrypted as JSON. */
export const reportContentSchema = z.union([friendSchema, answerSchema]);
export type ReportContent = z.infer<typeof reportContentSchema>;

/** What every report has. */
interface About {
  readonly gameId: string;
  readonly reason: ReportReason | null;
  readonly language: Language;
  readonly at: number;
}

export interface NewReport extends About {
  /** Who reports. */
  readonly by: Side;
  /** The nickname of the other person. */
  readonly name: string | null;
  /** The whole chat, where each `role` is a side. */
  readonly messages: readonly ChatMessage[];
}

/** One answer in a game against the AI. It has the character, so it is never clear text outside its game. */
export interface NewAnswerReport extends About, z.infer<typeof answerSchema> {
  readonly messageId: string;
}

function write(key: Buffer, id: string, about: About, content: ReportContent): Report {
  const { reason, language, at } = about;
  return { type: "report", id, reportedAt: at, reason, language, text: encrypt(key, id, JSON.stringify(content)) };
}

/** Writes the reports of friends, already encrypted. They never have what the person who reports wrote. */
export const createReporter =
  (key: Buffer) =>
  ({ by, name, messages, ...about }: NewReport): Report => {
    const reported = otherSide(by);
    const texts = messages.flatMap((message) => (message.role === reported && "text" in message ? [message.text] : []));
    return write(key, `${about.gameId}/${by}`, about, { name, messages: texts.slice(-MAX_MESSAGES) });
  };

/** Writes the reports of an answer, already encrypted. */
export const createAnswerReporter =
  (key: Buffer) =>
  ({ messageId, character, question, answer, ...about }: NewAnswerReport): Report =>
    write(key, `${about.gameId}/${messageId}`, about, { character, question, answer });

export type Reporter = ReturnType<typeof createReporter>;
export type AnswerReporter = ReturnType<typeof createAnswerReporter>;
