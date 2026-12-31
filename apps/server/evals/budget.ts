import { setImmediate as nextMoment } from "node:timers/promises";
import type { AiCall } from "../src/ai";

/** After one of these, no other call can work. */
const HOPELESS = ["unauthorized", "no_money", "bad_request"] as const;
type Hopeless = (typeof HOPELESS)[number];

export const isHopeless = (result: AiCall["result"]): result is Hopeless => HOPELESS.some((code) => code === result);

/** Why the run doesn't start more calls. */
export type StopReason = "limit" | "interrupted" | "not_saved" | Hopeless;

/** Before each call, makes sure that nothing stopped the run, and that the limit has room for all that it can cost. */
export function createBudget(limitUsd: number) {
  const calls: AiCall[] = [];
  let started = 0;
  let spentUsd = 0;
  let runningUsd = 0;
  let stopped: StopReason | null = null;

  /** The first reason stays, except the limit: any other one is more important. */
  function stop(reason: StopReason) {
    if (stopped === null || stopped === "limit") stopped = reason;
  }

  return {
    /** All of them, also the ones of a question or a game that didn't finish. */
    calls: calls as readonly AiCall[],
    /** Null while calls can start. From the first call that doesn't fit, nothing else starts. */
    get stopped() {
      return stopped;
    },
    stop,
    /** False if the call must not start. */
    start(mostUsd: number) {
      if (stopped === null && spentUsd + runningUsd + mostUsd > limitUsd) stop("limit");
      if (stopped !== null) return false;
      started += 1;
      runningUsd += mostUsd;
      return true;
    },
    end(call: AiCall) {
      calls.push(call);
      runningUsd -= call.mostUsd;
      spentUsd += call.costUsd ?? call.mostUsd;
      if (isHopeless(call.result)) stop(call.result);
    },
    /** When `askRival` stops a call, the call ends a moment later. Without this, its cost could be missing. */
    async allEnded() {
      while (calls.length < started) await nextMoment();
    },
  };
}

export type Budget = ReturnType<typeof createBudget>;
