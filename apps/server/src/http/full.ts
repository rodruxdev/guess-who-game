/** From this part of the memory of Redis, nobody starts anything new. Without room, the open games would stop too. */
const FULL = 0.8;
/** How long an answer of Redis is good. */
const ASK_MS = 5_000;

export interface IsFullOptions {
  /** The used part of the memory of Redis, from 0 to 1. Null if nobody knows it. */
  readonly memoryUsed: () => Promise<number | null>;
  readonly now: () => number;
  readonly log: { warn(message: string): void; info(message: string): void };
}

/** Says if Redis is almost full. It never fails: without an answer, people can start. */
export function createIsFull({ memoryUsed, now, log }: IsFullOptions): () => Promise<boolean> {
  let askedAt = -Infinity;
  let answer = Promise.resolve(false);
  let wasFull = false;

  async function ask(): Promise<boolean> {
    let used: number | null;
    try {
      used = await memoryUsed();
    } catch {
      return false;
    }
    const isFull = used !== null && used >= FULL;
    if (isFull && !wasFull) log.warn("Redis is almost full, so nobody can start a game or a room");
    if (!isFull && wasFull) log.info("Redis has room again for new games and rooms");
    wasFull = isFull;
    return isFull;
  }

  return () => {
    if (now() - askedAt >= ASK_MS) {
      askedAt = now();
      answer = ask();
    }
    return answer;
  };
}
