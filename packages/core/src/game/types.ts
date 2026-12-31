import type { QuestionCode } from "../shared";
import type { TIMER_MINUTES } from "./limits";

/** Everything here is plain JSON data, so a server can own the state later. */

export type Side = "player" | "rival";
export type Mode = "human" | "ai";
export type TimerMinutes = (typeof TIMER_MINUTES)[number];

export type Phase =
  | "choosing"
  | "asking"
  | "answering"
  | "reviewing"
  | "lowering"
  /** The whole of a game in call mode: both sides guess and move their cards when they want. */
  | "calling"
  | "ended";

export interface GameSetup {
  /** The 24 opaque character ids both sides share. */
  readonly characters: readonly string[];
  /** Every name, alias or translation that gives a character away, by id. */
  readonly names: Readonly<Record<string, readonly string[]>>;
  readonly mode: Mode;
  /** Which side the AI plays. Only used in AI games. Default: "rival". */
  readonly aiSide?: Side;
  /** Per-step timer, or null for none. AI games never have one. */
  readonly timerMinutes?: TimerMinutes | null;
  /** For two people who talk in a call: no chat, no turns and no timer. Default: false. */
  readonly callMode?: boolean;
  /** AI games only; counts both sides. Default: DEFAULT_MESSAGE_LIMIT. */
  readonly messageLimit?: number;
}

export type QuestionOutcome = "open" | "accepted" | "unknown" | "unclear";

/** A written question, which only exists against the AI. */
export interface QuestionEntry {
  readonly type: "question";
  readonly id: number;
  readonly turnNumber: number;
  readonly side: Side;
  readonly text: string;
  /** The first answer, followed by one per request for a better one. */
  readonly answers: readonly string[];
  /** Requests for a better answer; the text may be empty. */
  readonly requests: readonly string[];
  readonly outcome: QuestionOutcome;
  /** Only when the outcome is "unclear": what the other side asked back; may be empty. */
  readonly clarification?: string;
}

/** A ready-made question between two people. It has only codes, so each one reads it in their language. */
export interface ReadyEntry {
  readonly type: "ready";
  readonly id: number;
  readonly turnNumber: number;
  readonly side: Side;
  readonly question: QuestionCode;
  /** Null until the other side answers, and also if their time ended first. */
  readonly answer: "yes" | "no" | "dontKnow" | null;
}

export interface GuessEntry {
  readonly type: "guess";
  readonly id: number;
  readonly turnNumber: number;
  readonly side: Side;
  readonly character: string;
  readonly correct: boolean;
}

export type HistoryEntry = QuestionEntry | ReadyEntry | GuessEntry;

export type EndReason =
  | "correct_guess"
  | "surrender"
  | "claimed"
  | "unknown_answers"
  | "no_discards"
  | "message_limit"
  | "abandoned"
  | "reported";

export interface GameResult {
  /** null means that nobody won: a draw or a report. */
  readonly winner: Side | null;
  readonly reason: EndReason;
  /** Only when the reason is "reported": the side that reported the other one and left. */
  readonly reportedBy?: Side;
}

export interface SideState {
  readonly secret: string | null;
  /** Character id at each board position. */
  readonly positions: readonly string[];
  /** Whether the card at each board position is lowered. */
  readonly down: readonly boolean[];
  readonly unknownCount: number;
  readonly missedTurns: number;
  readonly disconnectedAt: number | null;
}

/** Private to the rules (or the server). Give UIs and rivals `viewFor` instead. */
export interface GameState {
  readonly mode: Mode;
  readonly aiSide: Side | null;
  readonly timerMinutes: TimerMinutes | null;
  readonly callMode: boolean;
  readonly messageLimit: number | null;
  readonly characters: readonly string[];
  readonly names: Readonly<Record<string, readonly string[]>>;
  readonly phase: Phase;
  readonly firstTurn: Side;
  readonly turn: Side;
  readonly turnNumber: number;
  readonly sides: Readonly<Record<Side, SideState>>;
  readonly history: readonly HistoryEntry[];
  readonly messageCount: number;
  /** Invalid messages sent this turn by the side whose turn it is. */
  readonly invalidCount: number;
  /** Clearer questions asked for this turn. */
  readonly clarifyCount: number;
  readonly deadline: number | null;
  readonly aiIdleTurns: number;
  readonly aiLoweredThisTurn: boolean;
  readonly result: GameResult | null;
}

export interface ActionContext {
  /** Milliseconds, from any steady clock the caller owns. */
  readonly now: number;
}

/** Safe to send to both sides: never holds a secret or a lowered character. */
export type GameEvent =
  | { readonly type: "chose"; readonly side: Side }
  | { readonly type: "turnStarted"; readonly side: Side; readonly turnNumber: number }
  | { readonly type: "asked"; readonly side: Side; readonly text: string }
  | { readonly type: "answered"; readonly side: Side; readonly text: string }
  | { readonly type: "askedReady"; readonly side: Side; readonly question: QuestionCode }
  | { readonly type: "answeredReady"; readonly side: Side; readonly answer: "yes" | "no" }
  | { readonly type: "didNotKnow"; readonly side: Side; readonly count: number }
  | { readonly type: "betterRequested"; readonly side: Side; readonly text: string }
  | { readonly type: "clarifyRequested"; readonly side: Side; readonly text: string }
  | { readonly type: "accepted"; readonly side: Side }
  | {
      readonly type: "guessed";
      readonly side: Side;
      readonly character: string;
      readonly correct: boolean;
    }
  | {
      readonly type: "cardMoved";
      readonly side: Side;
      readonly position: number;
      readonly down: boolean;
    }
  | { readonly type: "invalidMessage"; readonly side: Side }
  | { readonly type: "timedOut"; readonly side: Side; readonly phase: Phase }
  | { readonly type: "disconnected"; readonly side: Side }
  | { readonly type: "reconnected"; readonly side: Side }
  | { readonly type: "ended"; readonly result: GameResult };

export type RejectionCode =
  /** Also for a person who sends what only the system may send. */
  | "unknown_action"
  | "malformed_action"
  | "message_too_long"
  | "game_ended"
  | "wrong_phase"
  | "not_your_turn"
  | "already_chosen"
  /** The game can't start until both sides have chosen. */
  | "not_ready"
  | "unknown_character"
  | "invalid_position"
  | "card_unchanged"
  | "empty_message"
  | "names_secret"
  | "guess_needs_confirmation"
  | "surrender_not_offered"
  | "ai_games_only"
  | "human_games_only"
  | "connection_unchanged"
  | "claim_not_available"
  | "clarify_not_available"
  | "not_due";

export interface Rejection {
  readonly code: RejectionCode;
  /**
   * Only for "guess_needs_confirmation": every character the message named.
   * It is worked out without looking at any secret.
   */
  readonly characters?: readonly string[];
}

export type ActionResult =
  | { readonly ok: true; readonly state: GameState; readonly events: readonly GameEvent[] }
  | { readonly ok: false; readonly state: GameState; readonly rejection: Rejection };

export interface OwnView {
  readonly secret: string | null;
  readonly cards: readonly { readonly character: string; readonly down: boolean }[];
  readonly upCount: number;
  readonly unknownCount: number;
  readonly missedTurns: number;
  readonly canSurrender: boolean;
}

export interface OtherView {
  readonly hasChosen: boolean;
  /** null until the game has ended. */
  readonly secret: string | null;
  /** Up or down by position. The characters are never included. */
  readonly down: readonly boolean[];
  readonly upCount: number;
  readonly unknownCount: number;
  readonly missedTurns: number;
  readonly connected: boolean;
}

export interface GameView {
  readonly side: Side;
  readonly mode: Mode;
  readonly callMode: boolean;
  readonly phase: Phase;
  readonly firstTurn: Side;
  /** While choosing and in call mode it means nothing: see `toAct`. */
  readonly turn: Side;
  readonly turnNumber: number;
  /** The side the game is waiting for; null while choosing, in call mode and once ended. */
  readonly toAct: Side | null;
  readonly canGuess: boolean;
  /** Requests for a better answer left on the open question. */
  readonly requestsLeft: number;
  /** Requests for a clearer question left to the side answering the open question. */
  readonly clarificationsLeft: number;
  readonly own: OwnView;
  readonly other: OtherView;
  readonly history: readonly HistoryEntry[];
  readonly messageCount: number;
  readonly messageLimit: number | null;
  readonly invalidCount: number;
  readonly deadline: number | null;
  /** Earliest time this side may claim the win; null when it cannot. */
  readonly claimWinAt: number | null;
  readonly result: GameResult | null;
}

export type SummaryEntry =
  | (QuestionEntry & { readonly markedAsNotMatching: boolean })
  | ReadyEntry
  | GuessEntry;

export interface GameSummary {
  readonly result: GameResult;
  /** A secret is null if the game ended before that side chose. */
  readonly secrets: Readonly<Record<Side, string | null>>;
  readonly history: readonly SummaryEntry[];
}
