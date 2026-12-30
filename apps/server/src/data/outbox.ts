import type { Entry, Outbox } from "../records";
import type { Client } from "./connection";
import { nameOf } from "./names";

/**
 * A hash with the JSON of each entry by its name, such as "report:1b9d/player". The scripts of `saved.ts`
 * write in it. It has no time limit, because an entry waits until SQLite has it.
 */
export const OUTBOX_KEY = "outbox";

/** More than this at the same time waits for the next look. */
const MAX_ENTRIES = 100;

interface RedisOutbox extends Outbox {
  /** How many entries there are. */
  readonly count: () => Promise<number>;
}

export function createOutbox(redis: Client): RedisOutbox {
  return {
    count: () => redis.hLen(OUTBOX_KEY),

    async some() {
      // At random, so that entries that always fail don't block the others.
      const found = await redis.hRandFieldCountWithValues(OUTBOX_KEY, MAX_ENTRIES);
      return found.map(({ value }) => JSON.parse(value) as Entry);
    },

    async remove(entry) {
      await redis.hDel(OUTBOX_KEY, nameOf(entry));
    },
  };
}
