import { type AiCall, createOpenAiRival, type OpenAiRival, type OpenAiRivalOptions } from "../src/ai";
import type { Budget } from "./budget";

/** The AI of one question or one game. */
export interface Seat {
  readonly rival: OpenAiRival;
  readonly calls: readonly AiCall[];
  /** The limit didn't let it make its last call, so that failure isn't of the AI. */
  readonly isStopped: boolean;
}

export function openSeat(options: Omit<OpenAiRivalOptions, "beforeCall" | "onCall">, budget: Budget): Seat {
  const calls: AiCall[] = [];
  let isStopped = false;
  const rival = createOpenAiRival({
    ...options,
    beforeCall(mostUsd) {
      isStopped = !budget.start(mostUsd);
      if (isStopped) throw new Error("The limit has no room for this call");
    },
    onCall(call) {
      calls.push(call);
      budget.end(call);
    },
  });
  return {
    rival,
    calls,
    get isStopped() {
      return isStopped;
    },
  };
}
