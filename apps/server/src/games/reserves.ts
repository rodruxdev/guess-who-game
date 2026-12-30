import type { AiBudget, AiLimits, Reserve } from "./ai";
import type { Log } from "./log";

/** The part of the budget that is almost all of it. The alert of Grafana has the same number. */
const ALMOST = 0.8;

/**
 * Reserves the money of each try, and warns in the log when little is left. Redis adds each reserve in one step, so
 * only one server sees that the total crosses a line.
 */
export function createReserves(budget: AiBudget, { newGames, calls }: AiLimits, log: Log) {
  /** So this server says it once, until a try fits again. */
  let isRefusing = false;

  function warn(spent: number, limit: number, message: string): void {
    const [spentUsd, limitUsd] = [spent / 1_000_000, limit / 1_000_000];
    log.warn({ spentUsd, limitUsd, percent: Math.floor((100 * spent) / limit) }, message);
  }

  /** Null if there is no money for a try that can cost this. */
  return async (most: number): Promise<Reserve | null> => {
    const { total, reserve } = await budget.reserve(most, calls);
    const wasRefusing = isRefusing;
    isRefusing = reserve === null;
    // Without a budget there is no AI, and nothing to warn about.
    if (isRefusing && !wasRefusing && calls > 0) {
      warn(total, calls, "The AI couldn't play: this try would go over the second limit of today");
    }
    const crosses = (line: number) => reserve !== null && total - most < line && total >= line;
    if (crosses(ALMOST * newGames)) warn(total, newGames, "The AI money of today is almost gone");
    if (crosses(newGames)) warn(total, newGames, "The AI money of today is spent: no new games with the AI until tomorrow");
    return reserve;
  };
}
