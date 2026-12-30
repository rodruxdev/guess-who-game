import { otherSide, type Side } from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";
import type { Language } from "@whox-that/core/shared";
import { z } from "zod";
import { encrypt } from "./encryption";
import type { Report, ReportReason } from "./entries";

/** The last ones are enough to understand what happened. */
const MAX_MESSAGES = 100;

/** The text of a report, before it is encrypted as JSON. */
export const reportContentSchema = z.strictObject({
  /** The nickname of the reported person, or null. */
  name: z.string().nullable(),
  /** What they wrote, in order. */
  messages: z.array(z.string()),
});
export type ReportContent = z.infer<typeof reportContentSchema>;

export interface NewReport {
  readonly gameId: string;
  /** Who reports. */
  readonly by: Side;
  readonly reason: ReportReason | null;
  readonly language: Language;
  /** The nickname of the other person. */
  readonly name: string | null;
  /** The whole chat, where each `role` is a side. */
  readonly messages: readonly ChatMessage[];
  readonly at: number;
}

/** Writes reports, already encrypted. They never have what the person who reports wrote. */
export function createReporter(key: Buffer) {
  return ({ gameId, by, reason, language, name, messages, at }: NewReport): Report => {
    const id = `${gameId}/${by}`;
    const reported = otherSide(by);
    const texts = messages.flatMap((message) => (message.role === reported && "text" in message ? [message.text] : []));
    const content: ReportContent = { name, messages: texts.slice(-MAX_MESSAGES) };
    return { type: "report", id, reportedAt: at, reason, language, text: encrypt(key, id, JSON.stringify(content)) };
  };
}

export type Reporter = ReturnType<typeof createReporter>;
