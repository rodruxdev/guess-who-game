import { type AiCall, createOpenAiRival, type OpenAiRival, type OpenAiRivalOptions } from "../src/ai";
import { type Budget, isHopeless } from "./budget";

/** The AI of one question or one game. */
export interface Seat {
  readonly rival: OpenAiRival;
  readonly calls: readonly AiCall[];
  /** Stops the call that is running. */
  readonly signal: AbortSignal;
  /** The run stopped before this seat could finish, so its last failure isn't of the AI. */
  readonly isStopped: boolean;
}

export function openSeat(
  options: Omit<OpenAiRivalOptions, "beforeCall" | "onCall">,
  budget: Budget,
  signal: AbortSignal,
): Seat {
  const calls: AiCall[] = [];
  let isStopped = false;
  const rival = createOpenAiRival({
    ...options,
    beforeCall(mostUsd) {
      if (budget.start(mostUsd)) return;
      isStopped = true;
      throw new Error("The run doesn't start more calls");
    },
    onCall(call) {
      calls.push(call);
      budget.end(call);
      if (isHopeless(call.result)) isStopped = true;
    },
  });
  return {
    rival,
    calls,
    signal,
    get isStopped() {
      return isStopped || signal.aborted;
    },
  };
}
