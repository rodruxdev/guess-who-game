import { z } from "zod";
import { characterSchema } from "../characters";
import { CHARACTER_COUNT } from "../game";
import { idSchema, languageSchema, nicknameSchema, sentAtSchema } from "./fields";
import { countSchema, endReasonSchema, questionCodeSchema, sideSchema, summarySchema, viewSchema } from "./view";

const textSchema = z.strictObject({
  id: idSchema,
  role: sideSchema,
  text: z.string(),
  status: z.enum([
    "sent",
    /** The AI found it off-topic, abusive or asking for the name. */
    "invalid",
    /** The person who wrote it saw the warning and sent it anyway. The other one sees an alert. */
    "may_be_offensive",
  ]),
});

/** What someone says with a button, or the fixed reply to an invalid message. */
const buttonSchema = z.strictObject({
  id: idSchema,
  role: sideSchema,
  key: z.enum([
    "chat.invalidMessage",
    "chat.yes",
    "chat.no",
    "chat.dontKnow",
    "chat.requestBetter",
    "chat.askToClarify",
  ]),
  params: z.strictObject({}),
});

/** A ready-made question. `questionText` writes it in the language of each screen. */
const readySchema = z.strictObject({
  id: idSchema,
  role: sideSchema,
  key: z.literal("chat.question"),
  params: z.strictObject({ question: questionCodeSchema }),
});

const event = <Key extends string, Params extends z.ZodRawShape>(key: Key, params: Params) =>
  z.strictObject({
    id: idSchema,
    role: z.literal("system"),
    key: z.literal(key),
    params: z.strictObject(params),
  });

/** One line of the chat. The screens translate each `key` and fill it with its `params`. */
const chatMessageSchema = z.union([
  textSchema,
  z.discriminatedUnion("key", [
    buttonSchema,
    readySchema,
    event("event.turnStarted", { side: sideSchema, turnNumber: countSchema }),
    /** With the name of the character. */
    event("event.guessed", { side: sideSchema, character: z.string(), correct: z.boolean() }),
    event("event.rivalMovedCards", { lowered: countSchema, raised: countSchema, upCount: countSchema }),
    event("event.ended", { winner: z.enum(["player", "rival", "none"]), reason: endReasonSchema }),
  ]),
]);

const rivalSchema = z.discriminatedUnion("type", [
  /** The `room` message says whether they are connected. `view.other` only knows it while playing. */
  z.strictObject({ type: z.literal("person"), name: nicknameSchema }),
  z.strictObject({
    type: z.literal("ai"),
    /** Then the game waits for the person's `rivalChoice`. */
    hasStopped: z.boolean(),
    /** It has stopped because it can't play today, so asking it again won't help until tomorrow. */
    isResting: z.boolean(),
  }),
  z.strictObject({ type: z.literal("simple") }),
]);

/** One game, complete, as one person may see it. The server sends it again after each change. */
export const gameMessageSchema = z
  .strictObject({
    id: idSchema,
    /** Grows with each change, so the browser can ignore a message that arrives late. */
    version: countSchema,
    sentAt: sentAtSchema,
    /** Of the chat. */
    language: languageSchema,
    characters: z.array(characterSchema).length(CHARACTER_COUNT).readonly(),
    view: viewSchema,
    messages: z.array(chatMessageSchema).readonly(),
    rival: rivalSchema,
    rivalTyping: z.boolean(),
    /** The AI plays or has played in this game, so its answers can be reported. */
    hasAiAnswers: z.boolean(),
    summary: summarySchema.nullable(),
  })
  .refine(
    ({ view, summary }) => (view.phase === "ended") === (summary !== null),
    "A game has a summary when it has ended, and only then",
  );

export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type GameMessage = z.infer<typeof gameMessageSchema>;
