import type { Language } from "@whox-that/core/shared";
import { z } from "zod";
import { encrypt } from "./encryption";
import type { Report, ReportReason } from "./entries";

/** The text of a report, before it is encrypted as JSON. */
export const reportContentSchema = z.strictObject({
  /** The name of the rival's character. Without it, nobody could say if the answer is wrong. */
  character: z.string(),
  question: z.string(),
  answer: z.string(),
});

/** One answer in a game against the AI. It has the character, so it is never clear text outside its game. */
interface NewAnswerReport extends z.infer<typeof reportContentSchema> {
  readonly gameId: string;
  readonly messageId: string;
  readonly reason: ReportReason | null;
  readonly language: Language;
  readonly at: number;
}

/** Writes the reports of an answer, already encrypted. */
export const createAnswerReporter =
  (key: Buffer) =>
  ({ gameId, messageId, reason, language, at, character, question, answer }: NewAnswerReport): Report => {
    const id = `${gameId}/${messageId}`;
    const text = encrypt(key, id, JSON.stringify({ character, question, answer }));
    return { type: "report", id, reportedAt: at, reason, language, text };
  };

export type AnswerReporter = ReturnType<typeof createAnswerReporter>;
