import type { Rival } from "@whox-that/core/rival";
import type { AiNumbers } from "../records";
import type { Log } from "./log";
import { wait } from "./wait";

/** What the games need to know of each request to the AI. It has no texts. */
export interface AiCall {
  readonly model: string;
  readonly promptVersion: string;
  /** Null when nobody knows them. */
  readonly tokens: { readonly input: number; readonly output: number } | null;
  readonly costUsd: number | null;
  /** The call can't cost more than this. */
  readonly mostUsd: number;
  /** "ok", or the code of a failure. */
  readonly result: string;
}

/** A rival that tells each of its calls when it ends, also the ones that were stopped. */
export type NewAi = (onCall: (call: AiCall) => void) => Rival;

/** What the AI has cost today in all the games, in millionths of a dollar. Both fail without the store. */
export interface AiBudget {
  spent(): Promise<number>;
  spend(amount: number): Promise<void>;
}

/** Also in millionths of a dollar for each day. */
export interface AiLimits {
  /** From here, no new game has the AI. */
  readonly newGames: number;
  /** From here, no game calls it, so many games that started at once can't spend without end. */
  readonly calls: number;
}

/** How long to wait for a call that was stopped to tell its cost. */
const STOPPING_MS = 1_000;

/** Never less than the real cost. */
const costOf = ({ costUsd, mostUsd }: AiCall) => Math.ceil((costUsd ?? mostUsd) * 1_000_000);

/** Adds these calls to the numbers of a game, which are null before the first one. */
export function addCalls(numbers: AiNumbers | null, calls: readonly AiCall[]): AiNumbers | null {
  const last = calls.at(-1);
  if (!last) return numbers;
  const sum = (valueOf: (call: AiCall) => number) => calls.reduce((total, call) => total + valueOf(call), 0);
  return {
    model: last.model,
    promptVersion: last.promptVersion,
    calls: (numbers?.calls ?? 0) + calls.length,
    failures: (numbers?.failures ?? 0) + calls.filter(({ result }) => result !== "ok").length,
    inputTokens: (numbers?.inputTokens ?? 0) + sum(({ tokens }) => tokens?.input ?? 0),
    outputTokens: (numbers?.outputTokens ?? 0) + sum(({ tokens }) => tokens?.output ?? 0),
    cost: (numbers?.cost ?? 0) + sum(costOf),
  };
}

/** One try of the AI. Each call is charged when it ends, whatever happens with the game. */
export function openAi(newAi: NewAi, budget: AiBudget, log: Log) {
  const calls: AiCall[] = [];
  const charges: Promise<void>[] = [];
  let work: Promise<unknown> = Promise.resolve();

  const ai = newAi((call) => {
    calls.push(call);
    charges.push(
      budget.spend(costOf(call)).catch((err: unknown) => log.error({ err }, "The cost of a call wasn't saved")),
    );
  });
  /** `askRival` doesn't wait for a rival that it stops, so this remembers what it was doing. */
  const following =
    (job: keyof Rival): Rival[typeof job] =>
    (context) => {
      const working = ai[job](context);
      work = working.catch(() => undefined);
      return working;
    };
  const rival: Rival = {
    answer: following("answer"),
    playTurn: following("playTurn"),
    findMismatches: following("findMismatches"),
  };

  return {
    rival,
    /** All its calls, already charged. */
    async allCalls(): Promise<readonly AiCall[]> {
      const isOver = new AbortController();
      await Promise.race([work, wait(STOPPING_MS, isOver.signal)]);
      isOver.abort();
      await Promise.all(charges);
      return calls;
    },
  };
}
