import { z } from "zod";

/** Every error that the server can answer with. The screens have the text of each one. */
export const ERROR_CODES = [
  /** What the browser sent doesn't fit its schema. */
  "invalid_request",
  /** This person has no game with this id. */
  "game_not_found",
  /** No open room has this code, or this person isn't in the room they want to watch. */
  "room_not_found",
  /** The room already has two people. */
  "room_full",
  /** The nickname may be offensive or has a link, so the person has to type another one. */
  "offensive_nickname",
  /**
   * This person has no AI games left: an account until tomorrow, and a guest until they sign in. Also when their
   * network has used all of today. The simple rival has no limit.
   */
  "no_ai_games_left",
  /** The app has spent its AI budget of the day. The simple rival still plays. */
  "ai_budget_spent",
  /** The game or the room doesn't allow it, or not yet: a rematch before the end, for example. */
  "not_available",
  /** This person, or everybody in their network, has started or joined too much in the last minutes. */
  "too_many_requests",
  /** The server has no memory for a new game or room. The open ones go on. */
  "server_full",
  /** Something broke in the server. */
  "server_error",

  // From here on, only in the replies to socket messages.

  /** The rules refused the action. The error also has their `rejection`. */
  "rejected",
  /** The text may be offensive and wasn't delivered. The person edits it or sends it anyway. */
  "may_be_offensive",
  /** The text has a link. */
  "link_not_allowed",
  /** This person has sent too many messages in a few seconds. */
  "too_many_messages",
  /** The browser sent something else before `watch`. */
  "not_watching",
  /** Someone who isn't the admin sent `start`. */
  "not_admin",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** The errors that an HTTP request can get, with their status. */
export const HTTP_STATUS = {
  invalid_request: 400,
  game_not_found: 404,
  room_not_found: 404,
  room_full: 409,
  offensive_nickname: 422,
  no_ai_games_left: 429,
  ai_budget_spent: 503,
  not_available: 409,
  too_many_requests: 429,
  server_full: 503,
  server_error: 500,
} as const satisfies Partial<Record<ErrorCode, number>>;

/** The body of every HTTP error. */
export const errorBodySchema = z.strictObject({
  error: z.strictObject({
    code: z.enum(Object.keys(HTTP_STATUS) as (keyof typeof HTTP_STATUS)[]),
  }),
});
