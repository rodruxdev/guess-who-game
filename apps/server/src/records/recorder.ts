import { setTimeout as wait } from "node:timers/promises";
import type { Archive, Entry, Outbox } from "./entries";

/** How often a server looks at the outbox, if it knows that something waits there. */
const LOOK_MS = 30_000;
/** The same if it knows of nothing. Each entry is delivered at once, so only a server that stops or dies leaves some. */
const QUIET_MS = 5 * 60_000;
const FORGET_EVERY_MS = 60 * 60_000;
/** A look ends after so many, because all the others would probably fail too. */
const MAX_FAILURES = 3;
/** How long a report lasts. */
const REPORT_MS = 30 * 24 * 60 * 60_000;

export interface RecorderOptions {
  readonly outbox: Outbox;
  readonly archive: Archive;
  readonly now: () => number;
  readonly log: { error(details: object, message: string): void };
}

export interface Recorder {
  /** Right after they are saved in the outbox. It doesn't fail, and nobody waits for it. */
  readonly deliver: (entries: readonly Entry[]) => void;
  /** Until `stop`, delivers what is still in the outbox and deletes the old reports and sessions. */
  readonly run: () => void;
  /** Waits for the entries that are on their way. */
  readonly stop: () => Promise<void>;
}

/** Moves the entries from the outbox to the archive. What fails stays in the outbox for the next time. */
export function createRecorder({ outbox, archive, now, log }: RecorderOptions): Recorder {
  const stopping = new AbortController();
  const delivering = new Set<Promise<void>>();
  let looking = Promise.resolve();
  let forgetAt = 0;
  let lookAt = 0;

  /** Runs some work, and says if it went well. A failure is logged once, until the same work goes well again. */
  function attempts(message: string) {
    let hasFailed = false;
    return async (work: () => Promise<void>, details: object = {}): Promise<boolean> => {
      try {
        await work();
        hasFailed = false;
      } catch (err) {
        if (!hasFailed) log.error({ err, ...details }, message);
        hasFailed = true;
      }
      return !hasFailed;
    };
  }
  const keeping = attempts("An entry is still in the outbox");
  const reading = attempts("The outbox can't be read");
  const forgetting = attempts("The old reports and sessions weren't deleted");

  /** Another server may do the same at once, because the archive never keeps an entry twice. */
  const keep = async (entry: Entry): Promise<boolean> => {
    const isKept = await keeping(
      async () => {
        await archive.keep(entry);
        await outbox.remove(entry);
      },
      { entry: entry.type },
    );
    if (!isKept) lookAt = 0;
    return isKept;
  };

  async function look(): Promise<void> {
    for (;;) {
      if (now() >= forgetAt) {
        await forgetting(async () => {
          await archive.forgetReports(now() - REPORT_MS);
          await archive.forgetSessions(now());
          forgetAt = now() + FORGET_EVERY_MS;
        });
      }
      try {
        await wait(LOOK_MS, undefined, { signal: stopping.signal });
      } catch {
        // The server is stopping.
        return;
      }
      if (now() < lookAt) continue;
      // Before it asks, so a delivery that fails meanwhile still counts.
      lookAt = now() + QUIET_MS;
      const isRead = await reading(async () => {
        let failures = 0;
        const entries = await outbox.some();
        // There can be more of them.
        if (entries.length > 0) lookAt = 0;
        // One by one, because each failure of a SQLite in a file can stop the whole process for a moment.
        for (const entry of entries) {
          if (failures === MAX_FAILURES || stopping.signal.aborted) return;
          if (!(await keep(entry))) failures++;
        }
      });
      if (!isRead) lookAt = 0;
    }
  }

  return {
    deliver(entries) {
      for (const entry of entries) {
        const delivery = keep(entry).then(() => void delivering.delete(delivery));
        delivering.add(delivery);
      }
    },

    run() {
      looking = look();
    },

    async stop() {
      stopping.abort();
      await Promise.all([looking, ...delivering]);
    },
  };
}
