import { setImmediate as nextMoment } from "node:timers/promises";
import type { AiCall } from "../src/ai";

/** Before each call, makes sure that the limit has room for all that the call can cost. */
export function createBudget(limitUsd: number) {
  const calls: AiCall[] = [];
  let started = 0;
  let spentUsd = 0;
  let runningUsd = 0;
  let isOver = false;

  return {
    /** All of them, also the ones of a question or a game that didn't finish. */
    calls: calls as readonly AiCall[],
    /** From the first call that doesn't fit, nothing else starts. */
    get isOver() {
      return isOver;
    },
    /** False if the call must not start. */
    start(mostUsd: number) {
      isOver ||= spentUsd + runningUsd + mostUsd > limitUsd;
      if (isOver) return false;
      started += 1;
      runningUsd += mostUsd;
      return true;
    },
    end(call: AiCall) {
      calls.push(call);
      runningUsd -= call.mostUsd;
      spentUsd += call.costUsd ?? call.mostUsd;
    },
    /** When `askRival` stops a call, the call ends a moment later. Without this, its cost could be missing. */
    async allEnded() {
      while (calls.length < started) await nextMoment();
    },
  };
}

export type Budget = ReturnType<typeof createBudget>;
