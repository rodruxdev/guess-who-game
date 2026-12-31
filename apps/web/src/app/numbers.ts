/** Numbers that the texts say, and that the browser can't ask for. If one changes in its place, change it here too. */

/** The age that a person must have to do it without asking their parents. We chose it for the texts. */
export const ADULT_AGE = 18;

/** For how long OpenAI can keep a text. docs/architecture.md, "AI rival", explains why. */
export const OPENAI_DAYS = 30;
/** For how long the service of the emails can keep one. It is the time of Resend: README.md, "Links by email". */
export const EMAIL_DAYS = 30;

/* In apps/server/src: */

/** REPORT_MS of records/recorder.ts. */
export const REPORT_DAYS = 30;
/** OF_A_GUEST and OF_AN_ACCOUNT of http/aiGames.ts. */
export const GUEST_AI_GAMES = 1;
export const DAILY_AI_GAMES = 3;
/** DAILY and TRIAL of the same file: for how long they are counted, with an account or without it. */
export const AI_COUNT_DAYS = 2;
export const GUEST_COUNT_DAYS = 30;
/** SECONDS of http/limits.ts. */
export const LIMIT_MINUTES = 10;
/** LINK_SECONDS of players/accounts.ts. */
export const LINK_MINUTES = 10;
/** SESSION_SECONDS of the same file. */
export const SESSION_DAYS = 30;
/** MAX_AGE of players/guests.ts. */
export const GUEST_DAYS = 30;
/** CLOSE_MS of rooms/room.ts. */
export const ROOM_MINUTES = 30;
