import OpenAI, { APIConnectionTimeoutError } from "openai";
import { z } from "zod";
import { failureOf } from "./openAi";

export interface ModeratorOptions {
  readonly apiKey: string;
  /** Where OpenAI is. Without it, the library decides. */
  readonly baseURL?: string;
  readonly log: { error(details: object, message: string): void };
  readonly fetch?: typeof fetch;
}

/** It is free. */
const MODEL = "omni-moderation-latest";
/** For the complete answer, because a person waits for it. */
const TIMEOUT_MS = 2_000;
/** After a failure, nobody waits for OpenAI for a while. */
const PAUSE_MS = 10_000;

/** There is more in it, such as the score of each category. */
const answerSchema = z.object({ results: z.tuple([z.object({ flagged: z.boolean() })]) });

/** The limit of the library ends when the answer starts, and this one covers all of it. */
async function inTime<Result>(work: (signal: AbortSignal) => Promise<Result>): Promise<Result> {
  const stopping = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new APIConnectionTimeoutError());
      stopping.abort();
    }, TIMEOUT_MS);
  });
  try {
    return await Promise.race([work(stopping.signal), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Asks OpenAI if a text may be offensive. If it doesn't answer, the text goes on as if it weren't. */
export function createModerator({ apiKey, baseURL, log, fetch }: ModeratorOptions) {
  // Its logs can have the texts.
  const client = new OpenAI({ apiKey, baseURL, fetch, logLevel: "off", maxRetries: 0 });
  let hasFailed = false;
  let pausedUntil = 0;

  return async function mayBeOffensive(text: string): Promise<boolean> {
    if (Date.now() < pausedUntil) return false;
    // This changes half an emoji. OpenAI could refuse it, and then nobody would check the text.
    const input = Buffer.from(text).toString();
    try {
      const answer = await inTime((signal) => client.moderations.create({ model: MODEL, input }, { signal }));
      const [{ flagged }] = answerSchema.parse(answer).results;
      hasFailed = false;
      return flagged;
    } catch (error) {
      if (!hasFailed) log.error({ reason: failureOf(error) }, "OpenAI doesn't check the messages");
      hasFailed = true;
      pausedUntil = Date.now() + PAUSE_MS;
      return false;
    }
  };
}
