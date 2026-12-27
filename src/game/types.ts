/** Everything here is plain JSON data, so a server can own the state later. */

export type Side = "player" | "rival";
export type Mode = "human" | "ai";
export type TimerMinutes = 1 | 2 | 5;

export type Phase =
  | "choosing"
  | "asking"
  | "answering"
  | "reviewing"
  | "lowering"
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
  /** AI games only; counts both sides. Default: 100. */
  readonly messageLimit?: number;
}

export type QuestionOutcome = "open" | "accepted" | "unknown" | "unanswered" | "unclear";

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

export interface GuessEntry {
  readonly type: "guess";
  readonly id: number;
  readonly turnNumber: number;
  readonly side: Side;
  readonly character: string;
  readonly correct: boolean;
}

export type HistoryEntry = QuestionEntry | GuessEntry;

export type EndReason =
  | "correct_guess"
  | "surrender"
  | "claimed"
  | "unknown_answers"
  | "no_discards"
  | "message_limit"
  | "abandoned";

export interface GameResult {
  /** null means a draw. */
  readonly winner: Side | null;
  readonly reason: EndReason;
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

export type Action =
  | { readonly type: "choose"; readonly character: string }
  | { readonly type: "ask"; readonly text: string }
  | { readonly type: "guess"; readonly character: string }
  | { readonly type: "answer"; readonly text: string }
  | { readonly type: "dontKnow" }
  | { readonly type: "requestBetter"; readonly text?: string }
  /** The answering side asks for a clearer question; the asker keeps the turn. */
  | { readonly type: "askToClarify"; readonly text?: string }
  | { readonly type: "accept" }
  | { readonly type: "setCard"; readonly position: number; readonly down: boolean }
  | { readonly type: "endTurn" }
  | { readonly type: "surrender" }
  /** The caller judged this side's message off-topic, abusive or asking for the name. */
  | { readonly type: "invalidMessage" }
  | { readonly type: "disconnect" }
  | { readonly type: "reconnect" }
  | { readonly type: "claimWin" }
  /** AI games only: this side left and didn't come back in time. The caller keeps that clock. */
  | { readonly type: "abandon" }
  /** Applies the step's timeout once its deadline has passed. Either side may send it. */
  | { readonly type: "tick" };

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
  | "unknown_action"
  | "game_ended"
  | "wrong_phase"
  | "not_your_turn"
  | "already_chosen"
  | "unknown_character"
  | "invalid_position"
  | "card_unchanged"
  | "empty_message"
  | "names_secret"
  | "guess_needs_confirmation"
  | "surrender_not_offered"
  | "ai_games_only"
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
  readonly phase: Phase;
  readonly firstTurn: Side;
  readonly turn: Side;
  readonly turnNumber: number;
  /** The side the game is waiting for; null while choosing and once ended. */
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
  | GuessEntry;

export interface GameSummary {
  readonly result: GameResult;
  /** A secret is null if the game ended before that side chose. */
  readonly secrets: Readonly<Record<Side, string | null>>;
  readonly history: readonly SummaryEntry[];
}
