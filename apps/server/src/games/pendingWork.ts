import type { Log } from "./log";
import type { Work, WorkStore } from "./store";
import { wait } from "./wait";

/** How often a server looks at the list of pending work. */
const LOOK_MS = 1_000;

export interface PendingWorkOptions<Type extends string> {
  readonly store: WorkStore<Type>;
  readonly doWork: (work: Work<Type>) => Promise<void>;
  /** How long this server has for itself the work that it takes. */
  readonly leaseMs: number;
  readonly now: () => number;
  readonly log: Log;
  /** Ends it. */
  readonly signal: AbortSignal;
}

/** Does the work that is due, also of servers that have stopped. */
export async function lookForWork<Type extends string>(options: PendingWorkOptions<Type>): Promise<void> {
  const { store, doWork, leaseMs, now, log, signal } = options;
  let hasFailed = false;
  for (;;) {
    await wait(LOOK_MS, signal);
    if (signal.aborted) return;
    try {
      const taken = await store.takeWork(now(), now() + leaseMs);
      await Promise.all(taken.map(doWork));
      hasFailed = false;
    } catch (err) {
      // Without the store, it fails each second.
      if (!hasFailed) log.error({ err }, "The pending work can't be done");
      hasFailed = true;
    }
  }
}
