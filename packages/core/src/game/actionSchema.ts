import { z } from "zod";
import { QUESTION_CODES } from "../shared";
import { MAX_MESSAGE_LENGTH } from "./limits";

/**
 * What a side can do. The ones with a text are only for AI games. The length is only limited here for a person: the
 * AI has its own limit.
 */
const sideActions = (text: z.ZodString) =>
  [
    z.strictObject({ type: z.literal("choose"), character: z.string() }),
    z.strictObject({ type: z.literal("ask"), text }),
    z.strictObject({ type: z.literal("guess"), character: z.string() }),
    z.strictObject({ type: z.literal("answer"), text }),
    /** Games between people only: a question by its code, and its answer. */
    z.strictObject({ type: z.literal("askReady"), question: z.enum(QUESTION_CODES) }),
    z.strictObject({ type: z.literal("answerReady"), answer: z.enum(["yes", "no"]) }),
    z.strictObject({ type: z.literal("dontKnow") }),
    z.strictObject({ type: z.literal("requestBetter"), text: text.optional() }),
    /** The answering side asks for a clearer question; the asker keeps the turn. */
    z.strictObject({ type: z.literal("askToClarify"), text: text.optional() }),
    z.strictObject({ type: z.literal("accept") }),
    z.strictObject({
      type: z.literal("setCard"),
      position: z.number().int().nonnegative(),
      down: z.boolean(),
    }),
    z.strictObject({ type: z.literal("endTurn") }),
    z.strictObject({ type: z.literal("surrender") }),
    z.strictObject({ type: z.literal("claimWin") }),
  ] as const;

/** Never accepted from a person. */
const systemActions = [
  /** Games between people only: their admin starts the game. The caller knows who that is. */
  z.strictObject({ type: z.literal("start") }),
  /** The caller judged this side's message off-topic, abusive or asking for the name. */
  z.strictObject({ type: z.literal("invalidMessage") }),
  z.strictObject({ type: z.literal("disconnect") }),
  z.strictObject({ type: z.literal("reconnect") }),
  /** Games between people only: this side leaves and reports the other, so nobody wins. */
  z.strictObject({ type: z.literal("report") }),
  /** AI games only: this side didn't come back in time or started something else, so nobody wins. The caller keeps that clock. */
  z.strictObject({ type: z.literal("abandon") }),
  /** AI games only: this side loses, also when the rules don't offer "surrender". */
  z.strictObject({ type: z.literal("giveUp") }),
  /** Applies the step's timeout once its deadline has passed. Either side may send it. */
  z.strictObject({ type: z.literal("tick") }),
] as const;

/** Everything a person can send. */
export const playerActionSchema = z.discriminatedUnion(
  "type",
  sideActions(z.string().max(MAX_MESSAGE_LENGTH)),
);

/** Everything the rules understand. */
export const actionSchema = z.discriminatedUnion("type", [
  ...sideActions(z.string()),
  ...systemActions,
]);

export type PlayerAction = Readonly<z.infer<typeof playerActionSchema>>;
export type Action = Readonly<z.infer<typeof actionSchema>>;
