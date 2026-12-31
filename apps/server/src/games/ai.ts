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

/** What a rival has to do around its calls. */
export interface AroundCalls {
  /** Before them, with the most that each one can cost. If it fails, the rival calls nobody. */
  readonly reserve: (mostUsd: readonly number[]) => Promise<void>;
  /** When each one ends, also if it was stopped. */
  readonly onCall: (call: AiCall) => void;
}
/** `personId` is the person who plays. */
export type NewAi = (around: AroundCalls, personId: string) => Rival;

/** The money of one try. */
export interface Reserve {
  /** Changes it for what the try has cost. If it isn't called, or if it fails, the whole reserve stays spent. */
  settle(cost: number): Promise<void>;
}

/** The money of the AI today in all the games, in millionths of a dollar. Both methods fail without the store. */
export interface AiBudget {
  /** What it has cost, with the reserves of the tries that haven't ended. */
  spent(): Promise<number>;
  /**
   * Adds the most that a try can cost, and gives the new total. If that would go over `limit`, it adds nothing and
   * there is no reserve.
   */
  reserve(most: number, limit: number): Promise<{ readonly total: number; readonly reserve: Reserve | null }>;
}

/** Also in millionths of a dollar for each day. */
export interface AiLimits {
  /** From here, no new game has the AI. */
  readonly newGames: number;
  /** No try goes over this, so the total never does, however many games play at once. */
  readonly calls: number;
}

/** How long to wait for a call that was stopped to tell its cost. */
const STOPPING_MS = 1_000;

/** Never less than the dollars. */
const millionths = (usd: number) => Math.ceil(usd * 1_000_000);
const costOf = ({ costUsd, mostUsd }: AiCall) => millionths(costUsd ?? mostUsd);
const sum = (amounts: readonly number[]) => amounts.reduce((total, amount) => total + amount, 0);

/** If a try ended because the AI named its character. The person probably asked for it, to have a free game. */
export const hasNamed = (calls: readonly AiCall[]): boolean => calls.at(-1)?.result === "named_character";

/** Adds these calls to the numbers of a game, which are null before the first one. */
export function addCalls(numbers: AiNumbers | null, calls: readonly AiCall[]): AiNumbers | null {
  const last = calls.at(-1);
  if (!last) return numbers;
  const sumOf = (valueOf: (call: AiCall) => number) => sum(calls.map(valueOf));
  return {
    model: last.model,
    promptVersion: last.promptVersion,
    calls: (numbers?.calls ?? 0) + calls.length,
    failures: (numbers?.failures ?? 0) + calls.filter(({ result }) => result !== "ok").length,
    inputTokens: (numbers?.inputTokens ?? 0) + sumOf(({ tokens }) => tokens?.input ?? 0),
    outputTokens: (numbers?.outputTokens ?? 0) + sumOf(({ tokens }) => tokens?.output ?? 0),
    cost: (numbers?.cost ?? 0) + sumOf(costOf),
  };
}

/**
 * One try of the AI. Its money is reserved before the first call, and the total gets the real cost when the last
 * one ends, whatever happens with the game. If the server dies meanwhile, the reserve stays spent.
 */
export function openAi(newAi: NewAi, personId: string, reserve: (most: number) => Promise<Reserve | null>, log: Log) {
  const calls: AiCall[] = [];
  /** Until the AI needs money, there is nothing to settle. */
  let reserving: Promise<Reserve | null> | undefined;
  let work: Promise<unknown> = Promise.resolve();

  const around: AroundCalls = {
    async reserve(mostUsd) {
      reserving = reserve(sum(mostUsd.map(millionths)));
      if (!(await reserving)) throw new Error("There is no money");
    },
    onCall: (call) => void calls.push(call),
  };
  const ai = newAi(around, personId);

  async function settle(): Promise<void> {
    try {
      const reserved = await reserving?.catch(() => null);
      await reserved?.settle(sum(calls.map(costOf)));
    } catch (err) {
      log.error({ err }, "The cost of a call wasn't saved");
    }
  }
  /** `askRival` doesn't wait for a rival that it stops, so this remembers what it was doing. */
  const following =
    (job: keyof Rival): Rival[typeof job] =>
    (context) => {
      const working = ai[job](context);
      work = working.then(settle, settle);
      return working;
    };
  const rival: Rival = {
    answer: following("answer"),
    playTurn: following("playTurn"),
    findMismatches: following("findMismatches"),
  };

  return {
    rival,
    /** All its calls, and if there was money for them. Fails if nobody could know it. */
    async end(): Promise<{ readonly calls: readonly AiCall[]; readonly hadMoney: boolean }> {
      const isOver = new AbortController();
      await Promise.race([work, wait(STOPPING_MS, isOver.signal)]);
      isOver.abort();
      return { calls, hadMoney: reserving === undefined || (await reserving) !== null };
    },
  };
}
