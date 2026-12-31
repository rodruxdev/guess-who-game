import { z } from "zod";
import { TIMER_MINUTES } from "../game";
import { LANGUAGES, NICKNAMES } from "../shared";

/** Of a game or a chat message. Only the server knows what it means. */
export const idSchema = z.string().min(1).max(64);

export const languageSchema = z.enum(LANGUAGES);

/**
 * The server's clock, in milliseconds, when it sent the message. Deadlines use the same clock, so
 * the browser compares both and its own clock can be wrong.
 */
export const sentAtSchema = z.number();

/** Without 0, O, 1, I and L, which look alike. */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 6;

/** Accepts what a person types, and returns the code as the server writes it. */
export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`));

/** Of a person in a room, by its code. Null means none, and then each screen shows "Guest" in its language. */
export const nicknameSchema = z.enum(NICKNAMES).nullable();

export const roomSettingsSchema = z
  .strictObject({
    /** Of the chat. */
    language: languageSchema,
    /** Minutes for each step, or null for no timer. */
    timerMinutes: z.literal(TIMER_MINUTES).nullable(),
    callMode: z.boolean(),
  })
  .refine(
    ({ callMode, timerMinutes }) => !callMode || timerMinutes === null,
    "Call mode has no turns, so it has no timer",
  );

/**
 * What a person can watch: a game against the AI or the simple rival by its id, and a friend room
 * by its code. The server also replies with one of these, so the browser sends it back in `watch`.
 */
export const gamePlaceSchema = z.strictObject({ gameId: idSchema });
export const roomPlaceSchema = z.strictObject({ roomCode: roomCodeSchema });
export const placeSchema = z.union([gamePlaceSchema, roomPlaceSchema]);
