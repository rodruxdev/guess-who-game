import { MAX_MESSAGE_LENGTH, type RejectionCode } from "@whox-that/core/game";
import type { ErrorCode, GameMessage, Reply, ToBrowser } from "@whox-that/core/protocol";
import { cardOf } from "./situation";

type Refusal = Extract<Reply, { ok: false }>["error"];

const ERRORS: Record<Exclude<ErrorCode, "rejected">, string> = {
  invalid_request: `The server can't accept that. A message can have ${MAX_MESSAGE_LENGTH} characters at most, and a nickname 20.`,
  game_not_found: "The server doesn't have that game.",
  room_not_found: "There is no open room with that code, or you aren't in it.",
  room_full: "That room already has two people.",
  offensive_nickname: "That nickname may be offensive. Choose another one.",
  no_ai_games_left: "You have no more games against the AI today. A guest only has one, and a network has some each day.",
  ai_budget_spent: "Nobody can play against the AI until tomorrow.",
  too_many_requests: "You, or somebody in your network, have started or joined too much. Wait some minutes.",
  server_full: "The server has no room for new games now. The open ones go on. Wait some minutes.",
  not_available: "The game or the room doesn't allow that now. To start, for example, both people must be connected.",
  server_error: "The server failed or didn't answer in time. Check that Redis runs, and try again.",
  may_be_offensive: "That message may be offensive, so it wasn't sent. Write it in another way, or send it with /anyway.",
  link_not_allowed: "A message can't have a link.",
  too_many_messages: "You have sent too many messages. Wait some seconds.",
  not_watching: "The server doesn't know which game you are in. Go out with /quit, and start again.",
  not_admin: "Only the admin of the room can start the game.",
};

/** The others are for what this terminal can't send. */
const REJECTIONS: Partial<Record<RejectionCode, string>> = {
  game_ended: "The game has already ended.",
  wrong_phase: "That isn't possible in this step of the game.",
  not_your_turn: "It isn't your turn.",
  already_chosen: "You have already chosen your character.",
  not_ready: "Both people have to choose a character before the start.",
  card_unchanged: "That card is already like that.",
  empty_message: "The message is empty.",
  names_secret: "Don't write the name of your character. Say it in another way.",
  surrender_not_offered: "You can't give up yet.",
  claim_not_available: "You can't claim the win now.",
  clarify_not_available: "You can't ask for a clearer question any more. Answer it, or use /dontknow.",
};

/** Why the server refused something. The game has the names of its characters. */
export function explain(error: Refusal, game: GameMessage | null): string {
  if (error.code !== "rejected") return ERRORS[error.code];
  const { code, characters = [] } = error.rejection;
  if (code !== "guess_needs_confirmation") return REJECTIONS[code] ?? `The rules of the game refused that (${code}).`;
  const names = game ? characters.map((id) => cardOf(game, id)).join(" and ") : "a character";
  return `Your question names ${names}, so it wasn't sent. If you want to guess, use /guess and the number of the card.`;
}

export const CLOSED: Record<Parameters<ToBrowser["closed"]>[0]["reason"], string> = {
  opened_elsewhere: "You opened this in another terminal, so it stopped here.",
  room_closed: "The room has closed, because nobody was there or nobody asked for a rematch in time.",
  lost: "The server lost this game or room because of a failure, so you can't go on with it.",
};
