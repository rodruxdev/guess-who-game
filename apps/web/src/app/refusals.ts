import type { RejectionCode } from "@whox-that/core/game";
import type { ErrorCode } from "@whox-that/core/protocol";
import type { TRANSLATIONS } from "../i18n";
import type { RequestFailure, SendReply } from "../session";

export type Refusal = Extract<SendReply, { ok: false }>["error"];
export type ErrorKey = `error.${keyof (typeof TRANSLATIONS)["en"]["error"]}` | "connection.lost";

/** Null where there is nothing to say. NoAiDialog has the ones of a new game without the AI. */
const ERRORS: Record<Exclude<ErrorCode, "rejected"> | RequestFailure, ErrorKey | null> = {
  invalid_request: "error.ours",
  // Its page says it.
  game_not_found: null,
  room_not_found: "error.noRoom",
  room_full: "error.roomFull",
  no_ai_games_left: "error.notPossible",
  ai_budget_spent: "error.notPossible",
  not_available: "error.notPossible",
  too_many_requests: "error.tooManyTries",
  server_full: "error.full",
  server_error: "error.server",
  // Only about a text for a friend, and this page has none.
  may_be_offensive: "error.notPossible",
  link_not_allowed: "error.notPossible",
  too_many_messages: "error.tooFast",
  // The connection says it to the server again.
  not_watching: null,
  not_admin: "error.notAdmin",
  unreachable: "error.unreachable",
};

const REJECTIONS: Record<RejectionCode, ErrorKey | null> = {
  guess_needs_confirmation: "error.guessNeeded",
  names_secret: "error.namesOwn",
  message_too_long: "error.tooLong",
  // The time was over, or the other side did something at the same moment.
  game_ended: "error.movedOn",
  wrong_phase: "error.movedOn",
  not_your_turn: "error.movedOn",
  not_ready: "error.movedOn",
  // Two quick clicks.
  already_chosen: null,
  // The card is as the person wants it. The move before this one was refused.
  card_unchanged: null,
  // Their button is disabled.
  empty_message: null,
  claim_not_available: "error.friendBack",
  // The others only happen with a mistake of ours.
  clarify_not_available: "error.notPossible",
  surrender_not_offered: "error.notPossible",
  unknown_character: "error.notPossible",
  invalid_position: "error.notPossible",
  ai_games_only: "error.notPossible",
  human_games_only: "error.notPossible",
  unknown_action: "error.notPossible",
  malformed_action: "error.notPossible",
  connection_unchanged: "error.notPossible",
  not_due: "error.notPossible",
};

/** The text of why a request or an action was refused. */
export function refusalKey(refusal: Refusal | { readonly code: RequestFailure }, isGuess = false): ErrorKey | null {
  if ("rejection" in refusal) return REJECTIONS[refusal.rejection.code];
  // On a call, the guesses have a limit of their own.
  return isGuess && refusal.code === "too_many_messages" ? "error.guessWait" : ERRORS[refusal.code];
}
