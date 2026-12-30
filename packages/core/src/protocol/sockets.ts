import { z } from "zod";
import { playerActionSchema } from "../game";
import { ERROR_CODES } from "./errors";
import { idSchema, placeSchema } from "./fields";
import { gameMessageSchema } from "./gameMessage";
import { roomMessageSchema } from "./roomMessage";
import { rejectionSchema } from "./view";

/** Why a person reports. There is no free text, because we would have to read and protect it. */
export const REPORT_REASONS = [
  "offensive",
  /** The friend lies, or doesn't want to play. */
  "unfair",
  /** The AI's answer isn't true. */
  "wrong_answer",
] as const;

const noData = z.strictObject({});

/**
 * The data of each message to the server. After `watch`, the others are about the game or the room
 * that the person is watching, so they don't say which one.
 */
export const toServerSchemas = {
  watch: placeSchema,
  act: z.strictObject({
    action: playerActionSchema,
    /** After a `may_be_offensive`, to deliver the text with a mark. */
    sendAnyway: z.literal(true).optional(),
  }),
  /** The admin starts the game. */
  start: noData,
  /** Gives up, or leaves the room when nobody is playing. */
  leave: noData,
  report: z.strictObject({
    /** Only in AI games: the answer to report. In a friend game, it ends the game, and also works after the end. */
    messageId: idSchema.optional(),
    reason: z.enum(REPORT_REASONS).optional(),
  }),
  /** Only with a friend. Against the AI, a rematch is a new game. */
  rematch: noData,
  /** When the AI has stopped: go on with the simple rival, or ask the AI again. */
  rivalChoice: z.strictObject({ choice: z.enum(["simple", "tryAgain"]) }),
};

export const toBrowserSchemas = {
  game: gameMessageSchema,
  room: roomMessageSchema,
  /** The last message about what the person was watching. The browser must not connect again by itself. */
  closed: z.strictObject({
    reason: z.enum([
      /** The same person connected from another place. Two browsers would keep taking it from each other. */
      "opened_elsewhere",
      /** Nobody was left, or nobody asked for a rematch in time. */
      "room_closed",
      /** The server no longer has it, because of a failure. The connection stays, for the next game. */
      "lost",
    ]),
  }),
};

/** The server replies to each message with one of these. */
export const replySchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true) }),
  z.strictObject({
    ok: z.literal(false),
    error: z.discriminatedUnion("code", [
      z.strictObject({ code: z.literal("rejected"), rejection: rejectionSchema }),
      z.strictObject({ code: z.enum(ERROR_CODES).exclude(["rejected"]) }),
    ]),
  }),
]);

export type Reply = z.infer<typeof replySchema>;

/** Both directions as Socket.IO's types expect them: the last parameter receives the reply. */
export type ToServer = {
  [Name in keyof typeof toServerSchemas]: (
    data: z.input<(typeof toServerSchemas)[Name]>,
    reply: (reply: Reply) => void,
  ) => void;
};
export type ToBrowser = {
  [Name in keyof typeof toBrowserSchemas]: (
    message: z.infer<(typeof toBrowserSchemas)[Name]>,
  ) => void;
};
