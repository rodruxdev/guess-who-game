import type { Character } from "../characters";
import type { GameSummary, GameView, Rejection } from "../game";
import type { RivalFailure } from "../rival";
import type { Language } from "../shared";

export type MessageParams = Readonly<Record<string, string | number | boolean>>;

/** Translation keys of the messages without fixed text, with their parameters. */
export type MessageKey =
  /** { side, turnNumber } */
  | "event.turnStarted"
  /** { side, character: name, correct } */
  | "event.guessed"
  /** { lowered, raised, upCount } */
  | "event.rivalMovedCards"
  /** { winner: "player" | "rival" | "none", reason } */
  | "event.ended"
  /** The rival's fixed reply to an off-topic, abusive or name-fishing message. */
  | "chat.invalidMessage"
  /** Sent with a button, without typing anything. */
  | "chat.dontKnow"
  | "chat.requestBetter"
  | "chat.askToClarify";

export type ChatMessage =
  | {
      readonly id: string;
      readonly role: "player" | "rival";
      readonly text: string;
      readonly status: "sent" | "invalid";
    }
  | {
      readonly id: string;
      readonly role: "player" | "rival" | "system";
      readonly key: MessageKey;
      readonly params: MessageParams;
    };

export interface SessionError {
  readonly code: "load_failed" | "rival_unavailable";
  readonly canRetry: true;
}

/** Only the code: a text could hold the rival's character or what a person wrote. */
export interface ErrorReport {
  readonly code:
    | RivalFailure
    | "cards_not_loaded"
    /** All or some of them. The cards show names instead. */
    | "pictures_not_loaded"
    /** The browser refused, or the save was damaged and is now deleted. */
    | "save_not_read"
    | "save_not_written"
    /** The screens stopped working. */
    | "app_crashed";
}

/** Immutable: the same object until something changes. */
export interface SessionSnapshot {
  readonly status: "idle" | "loading" | "playing" | "ended";
  readonly language: Language;
  /** The 24 characters of the game or, before it, the ones drawn for the next one. */
  readonly characters: readonly Character[];
  /** The player's own view, never the GameState. */
  readonly view: GameView | null;
  readonly messages: readonly ChatMessage[];
  readonly rivalTyping: boolean;
  readonly error: SessionError | null;
  /** Only once the game has ended. */
  readonly summary: GameSummary | null;
  /** While idle: there is an unfinished game to go back to. */
  readonly canResume: boolean;
}

export type ActResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly rejection: Rejection };
