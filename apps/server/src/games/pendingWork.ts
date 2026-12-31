import type { Log } from "./log";
import type { Work, WorkStore } from "./store";
import { wait } from "./wait";

/** How often a server compares its clock with the next work that it knows. This asks the store nothing. */
const TICK_MS = 1_000;
/** It asks the store at least this often, for what nobody has thought of. */
const MAX_QUIET_MS = 5 * 60_000;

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
  /** Never later than the next work, if this server hears the others. */
  let lookAt = 0;
  store.onSoonerWork((due) => {
    lookAt = Math.min(lookAt, due);
  });
  for (;;) {
    await wait(TICK_MS, signal);
    if (signal.aborted) return;
    if (now() < lookAt) continue;
    // Before it asks, so it keeps what it hears meanwhile.
    lookAt = now() + MAX_QUIET_MS;
    try {
      const { work, nextDue } = await store.takeWork(now(), now() + leaseMs);
      lookAt = Math.min(lookAt, nextDue);
      await Promise.all(work.map(doWork));
      hasFailed = false;
    } catch (err) {
      lookAt = 0;
      // Without the store, it fails each second.
      if (!hasFailed) log.error({ err }, "The pending work can't be done");
      hasFailed = true;
    }
  }
}
