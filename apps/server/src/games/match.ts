import type { Character } from "@whox-that/core/characters";
import {
  type Action,
  applyAction,
  type GameEvent,
  type GameState,
  type PlayerAction,
  type Side,
} from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";

/** What every game has, against a rival or with a friend. It knows both characters, so nobody receives it. */
export interface Match {
  readonly id: string;
  readonly characters: readonly Character[];
  readonly state: GameState;
  /** The `role` of each one is a side of the state. */
  readonly messages: readonly ChatMessage[];
}

type WithoutId<Message> = Message extends unknown ? Omit<Message, "id"> : never;

export const addMessage = <M extends Match>(match: M, message: WithoutId<ChatMessage>): M => ({
  ...match,
  messages: [...match.messages, { ...message, id: `m${match.messages.length + 1}` }],
});

export const say = <M extends Match>(match: M, side: Side, text: string): M =>
  addMessage(match, { role: side, text, status: "sent" });

/** Applies a step of the rules, with what the chat tells about it. Throws if the rules refuse it. */
export function apply<M extends Match>(match: M, side: Side, action: Action, now: number): M {
  const result = applyAction(match.state, side, action, { now });
  if (!result.ok) throw new Error(`Rejected: ${result.rejection.code}`);
  return result.events.reduce(announce, { ...match, state: result.state });
}

/** What a person wrote in an action. Null if they wrote nothing. */
export function textOf(action: PlayerAction): string | null {
  const { text = "" } = "text" in action ? action : {};
  return text.trim() === "" ? null : text;
}

/** If a person says something with it, with a text or with a ready-made question or answer. */
export const isMessage = (action: PlayerAction): boolean =>
  textOf(action) !== null || action.type === "askReady" || action.type === "answerReady";

/** Adds to the chat what a person said, with text or with a button. The status is only for a text. */
export function showAction<M extends Match>(
  match: M,
  side: Side,
  action: PlayerAction,
  status: "sent" | "may_be_offensive" = "sent",
): M {
  const text = textOf(action);
  if (text !== null) return addMessage(match, { role: side, text, status });
  if (action.type === "askReady") {
    const { question } = action;
    return addMessage(match, { role: side, key: "chat.question", params: { question } });
  }
  if (action.type === "answerReady") return addMessage(match, { role: side, key: `chat.${action.answer}`, params: {} });
  if (action.type === "dontKnow" || action.type === "requestBetter" || action.type === "askToClarify") {
    return addMessage(match, { role: side, key: `chat.${action.type}`, params: {} });
  }
  return match;
}

function announce<M extends Match>(match: M, event: GameEvent): M {
  if (event.type === "turnStarted") {
    const { side, turnNumber } = event;
    return addMessage(match, { role: "system", key: "event.turnStarted", params: { side, turnNumber } });
  }
  if (event.type === "guessed") {
    const { side, correct } = event;
    const character = match.characters.find(({ id }) => id === event.character)?.name ?? "";
    return addMessage(match, { role: "system", key: "event.guessed", params: { side, character, correct } });
  }
  if (event.type === "ended") {
    const { winner, reason } = event.result;
    return addMessage(match, { role: "system", key: "event.ended", params: { winner: winner ?? "none", reason } });
  }
  return match;
}
