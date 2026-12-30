import { AsyncLocalStorage } from "node:async_hooks";
import type { Numbers, Part } from "./numbers";

type Fetch = typeof fetch;
/** Says if a text may be offensive. */
export type Check = (text: string) => Promise<boolean>;
export type Measure = <Result>(part: Part, operation: string, work: () => Promise<Result>) => Promise<Result>;

/** OpenAI answered with an error. For what is measured, that is a failure. */
class Refusal extends Error {
  readonly code: number;
  constructor(readonly response: Response) {
    super();
    this.code = response.status;
  }
}

/**
 * Counts what the moderator says. For it, a text that OpenAI couldn't check is the same as a fine one. So here
 * it receives a `fetch` that remembers if there was an answer about the text.
 */
export function watchedModerator(
  create: (fetch: Fetch) => Check,
  measure: Measure,
  textChecked: Numbers["textChecked"],
): Check {
  const checking = new AsyncLocalStorage<{ isAnswered: boolean }>();

  const check = create(async (input, init) => {
    try {
      const response = await measure("openai", "moderation", async () => {
        const received = await fetch(input, init);
        // Until the end of the answer, because it can also stop in the middle.
        await received.clone().arrayBuffer();
        if (!received.ok) throw new Refusal(received);
        return received;
      });
      const current = checking.getStore();
      if (current) current.isAnswered = true;
      return response;
    } catch (error) {
      if (error instanceof Refusal) return error.response;
      throw error;
    }
  });

  return async (text) => {
    const current = { isAnswered: false };
    const isFlagged = await checking.run(current, () => check(text));
    textChecked(isFlagged ? "flagged" : current.isAnswered ? "fine" : "not_checked");
    return isFlagged;
  };
}
