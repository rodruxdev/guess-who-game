/** The numbers of the rules. The other folders and the texts take them from here. */

export const CHARACTER_COUNT = 24;
/** Minutes for each step. Only for games against a person. */
export const TIMER_MINUTES = [1, 2, 5] as const;

/** For a person's texts. Counted like the `maxLength` of a text field. */
export const MAX_MESSAGE_LENGTH = 200;
/** AI games only; counts both sides. */
export const DEFAULT_MESSAGE_LIMIT = 100;
/** AI games only. In one turn, by the side whose turn it is: the last one ends it. */
export const MAX_INVALID_MESSAGES = 3;

/** AI games only. Requests for a better answer to one question. */
export const MAX_REQUESTS = 2;
/** AI games only. Requests for a clearer question in one turn. */
export const MAX_CLARIFICATIONS = 2;

/** "I don't know" answers of one side in the whole game: in AI games, from here it may surrender... */
export const SURRENDER_FROM = 5;
/** ...and here the game is a draw. */
export const UNKNOWN_DRAW = 10;
/** Turns in a row in which the AI lowers no card. */
export const IDLE_AI_TURNS_DRAW = 3;

/** Turns in a row that a person must miss before the other may claim the win. */
export const CLAIM_MISSED_TURNS = 2;
/** The same for a lost connection. */
export const CLAIM_WAIT_MS = 2 * 60_000;
/** AI games only: later than this, a game that was left is a draw. The caller keeps this clock. */
export const RESUME_HOURS = 24;
