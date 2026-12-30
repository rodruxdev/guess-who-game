import OpenAI from "openai";
import { z } from "zod";
import { failureOf } from "./openAi";

export interface ModeratorOptions {
  readonly apiKey: string;
  readonly log: { error(details: object, message: string): void };
  readonly fetch?: typeof fetch;
}

/** It is free. */
const MODEL = "omni-moderation-latest";
/** For the complete answer, because a person waits for it. */
const TIMEOUT_MS = 2_000;

/** There is more in it, such as the score of each category. */
const answerSchema = z.object({ results: z.tuple([z.object({ flagged: z.boolean() })]) });

/** Asks OpenAI if a text may be offensive. If it doesn't answer, the text goes on as if it weren't. */
export function createModerator({ apiKey, log, fetch }: ModeratorOptions) {
  // Its logs can have the texts.
  const client = new OpenAI({ apiKey, fetch, logLevel: "off", maxRetries: 0, timeout: TIMEOUT_MS });
  let hasFailed = false;

  return async function mayBeOffensive(text: string): Promise<boolean> {
    // This changes half an emoji. OpenAI could refuse it, and then nobody would check the text.
    const input = Buffer.from(text).toString();
    try {
      const [{ flagged }] = answerSchema.parse(await client.moderations.create({ model: MODEL, input })).results;
      hasFailed = false;
      return flagged;
    } catch (error) {
      if (!hasFailed) log.error({ reason: failureOf(error) }, "OpenAI doesn't check the messages");
      hasFailed = true;
      return false;
    }
  };
}
