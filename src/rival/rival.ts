import { z } from "zod";
import type { Character } from "../characters";
import { CHARACTER_COUNT, type GameView } from "../game";
import type { Language } from "../shared";

/** All a rival ever receives. `view` is the rival's own `viewFor`, never the GameState. */
export interface RivalContext {
  readonly view: GameView;
  /** Public data of the 24 characters both sides can see. */
  readonly characters: readonly Character[];
  /** The player's UI language. Replies follow the language of the question. */
  readonly language: Language;
  readonly signal: AbortSignal;
}

const textSchema = z.string().trim().min(1).max(300);
const characterIdsSchema = z
  .array(z.string())
  .max(CHARACTER_COUNT)
  .refine((ids) => new Set(ids).size === ids.length, "Repeated character");

const replySchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("answer"), text: textSchema }),
  /** A fair question it can't answer: the player keeps the turn. */
  z.strictObject({ type: z.literal("dontKnow"), text: textSchema }),
  z.strictObject({ type: z.literal("askToClarify"), text: textSchema }),
  /** Off-topic, abusive or fishing for the name. The UI shows a fixed reply. */
  z.strictObject({ type: z.literal("invalidMessage") }),
]);

const moveSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("ask"), text: textSchema }),
  z.strictObject({ type: z.literal("guess"), character: z.string() }),
  z.strictObject({ type: z.literal("requestBetter"), text: textSchema }),
  /** Accepts the answer, moves its own cards by character id, and may guess if one is left. */
  z.strictObject({
    type: z.literal("cards"),
    lower: characterIdsSchema,
    raise: characterIdsSchema,
    guess: z.string().nullable(),
  }),
  /** The player's text was not an answer: an "I don't know", or an invalid message. */
  z.strictObject({
    type: z.literal("notAnAnswer"),
    as: z.enum(["dontKnow", "invalidMessage"]),
  }),
]);

const mismatchesSchema = z.array(z.number().int().positive());

export type RivalReply = z.infer<typeof replySchema>;
export type RivalMove = z.infer<typeof moveSchema>;

/**
 * Plays one side. Each method may take as long as it needs and should stop when
 * the signal aborts. Results are checked by `askRival`, so an implementation can
 * return whatever a remote service sent.
 */
export interface Rival {
  /** Job 1: answers the player's open question about its own character. */
  answer(context: RivalContext): Promise<unknown>;
  /**
   * Job 2, by phase. "asking": a question or a guess. "reviewing" and "lowering":
   * what to do with the player's last answer.
   */
  playTurn(context: RivalContext): Promise<unknown>;
  /** After the end: ids of its questions whose answer didn't match the player's character. */
  findMismatches(context: RivalContext): Promise<unknown>;
}

/** Why there is no usable reply. Safe to report: it never holds the rival's text. */
export type RivalFailure =
  | "rival_timeout"
  | "rival_threw"
  | "rival_malformed"
  /** The shape is right, but the game doesn't allow it. */
  | "rival_broke_rule";

export type RivalResult<T> =
  | { readonly ok: true; readonly value: T }
  /** The game waits as it is, and the same call can be made again. */
  | {
      readonly ok: false;
      readonly reason: "rival_unavailable";
      readonly cause: RivalFailure;
      readonly canRetry: true;
    }
  | { readonly ok: false; readonly reason: "aborted"; readonly canRetry: false };

const unavailable = (cause: RivalFailure) =>
  ({ ok: false, reason: "rival_unavailable", cause, canRetry: true }) as const;

const MOVES_BY_PHASE: Partial<Record<GameView["phase"], readonly RivalMove["type"][]>> = {
  asking: ["ask", "guess"],
  reviewing: ["requestBetter", "cards", "notAnAnswer"],
  lowering: ["cards", "notAnAnswer"],
};

function fitsTheGame(move: RivalMove, { phase, own }: GameView): boolean {
  if (!MOVES_BY_PHASE[phase]?.includes(move.type)) return false;
  const ids = own.cards.map(({ character }) => character);
  if (move.type === "guess") return ids.includes(move.character);
  if (move.type !== "cards") return true;
  const { lower, raise, guess } = move;
  if (![...lower, ...raise].every((id) => ids.includes(id))) return false;
  if (lower.some((id) => raise.includes(id))) return false;
  const up = own.cards.filter(({ character, down }) =>
    down ? raise.includes(character) : !lower.includes(character),
  );
  return up.length > 0 && (guess === null || (up.length === 1 && up[0]?.character === guess));
}

const JOBS = {
  answer: replySchema,
  playTurn: moveSchema,
  findMismatches: mismatchesSchema,
} as const;

type Job = keyof typeof JOBS;

/** Enough for a real service. The scripted rival needs less than 2 seconds. */
const TIME_LIMIT_MS = 20_000;

/**
 * The only way to call a rival. An error only becomes its cause: the text could
 * hold the hidden character or details of a service. Waiting ends with the time
 * limit or with the caller's signal, and both also stop the rival's work.
 */
export async function askRival<J extends Job>(
  rival: Rival,
  job: J,
  context: RivalContext,
  timeLimitMs = TIME_LIMIT_MS,
): Promise<RivalResult<z.infer<(typeof JOBS)[J]>>> {
  const { signal, view } = context;
  const aborted = { ok: false, reason: "aborted", canRetry: false } as const;
  if (signal.aborted) return aborted;
  const work = new AbortController();
  let stop = () => {};
  const stopped = new Promise<never>((_resolve, reject) => {
    stop = () => {
      clearTimeout(timer);
      // First, so a reply that the rival sends on being stopped comes too late.
      reject(new Error("Stopped"));
      work.abort();
    };
  });
  const timer = setTimeout(stop, timeLimitMs);
  signal.addEventListener("abort", stop, { once: true });
  try {
    const reply: unknown = await Promise.race([
      rival[job]({ ...context, signal: work.signal }),
      stopped,
    ]);
    if (signal.aborted) return aborted;
    const checked = JOBS[job].safeParse(reply);
    if (!checked.success) return unavailable("rival_malformed");
    if (job === "playTurn" && !fitsTheGame(checked.data as RivalMove, view)) {
      return unavailable("rival_broke_rule");
    }
    return { ok: true, value: checked.data as z.infer<(typeof JOBS)[J]> };
  } catch {
    if (signal.aborted) return aborted;
    return unavailable(work.signal.aborted ? "rival_timeout" : "rival_threw");
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}
