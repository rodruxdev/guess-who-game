import type { Character } from "@whox-that/core/characters";
import type { GameSummary, GameView, PlayerAction, Rejection } from "@whox-that/core/game";
import type { ToBrowser, ToServer } from "@whox-that/core/protocol";
import type { RivalFailure } from "@whox-that/core/rival";
import type { Language } from "@whox-that/core/shared";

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
    /** The server sent something that this page can't read, so they have different versions. */
    | "message_not_read"
    /** The screens stopped working. */
    | "app_crashed";
  /** Only with `message_not_read`: its name, or the name of the message that it replies to. */
  readonly message?: keyof ToBrowser | keyof ToServer;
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

/** Works with React as `useSyncExternalStore(session.subscribe, session.getSnapshot)`. */
export interface GameSession {
  subscribe(this: void, listener: () => void): () => void;
  getSnapshot(this: void): SessionSnapshot;
  /** Draws the cards of the next game and loads their pictures, now and after each game. */
  prepare(this: void): void;
  /** Starts a game with the drawn cards, replacing any unfinished one. */
  start(this: void): Promise<void>;
  /** Goes back to the unfinished game. False if there is none that can be used. */
  resume(this: void): boolean;
  act(this: void, action: PlayerAction): ActResult;
  /** Repeats what failed. Does nothing without an error. */
  retry(this: void): void;
  /** New cards, and the other side starts. Only after the end. */
  rematch(this: void): Promise<void>;
  /** Stops the rival and closes the game. An unfinished one can be resumed for 24 hours. */
  leave(this: void): void;
  setLanguage(this: void, language: Language): void;
}
