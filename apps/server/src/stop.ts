import { setTimeout as wait } from "node:timers/promises";

/** Time for the open requests to finish and the connections to close. */
const LIMIT_MS = 10_000;

interface Log {
  info(message: string): void;
  error(message: string): void;
}

/** Closes the parts of the server in order and ends the process. */
export function createStop(steps: (() => Promise<unknown>)[], log: Log, exit: (code: number) => void) {
  let isStopping = false;

  async function closeAll() {
    for (const step of steps) await step();
  }

  return () => {
    // npm repeats the Ctrl+C that also comes from the terminal.
    if (isStopping) return;
    isStopping = true;
    log.info("Stopping");
    setTimeout(() => {
      log.error("Something didn't close in time");
      exit(1);
    }, LIMIT_MS);
    closeAll().then(
      () => exit(0),
      () => {
        log.error("Something failed while closing");
        exit(1);
      },
    );
  };
}

/** Goes on after a moment, for a step that waits for something that may never answer, such as Redis. */
export const atMost = (ms: number, step: () => Promise<unknown>) => () => Promise.race([step(), wait(ms)]);
