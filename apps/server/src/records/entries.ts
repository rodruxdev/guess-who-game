import type { EndReason } from "@whox-that/core/game";
import type { REPORT_REASONS } from "@whox-that/core/protocol";
import type { Language } from "@whox-that/core/shared";

export type ReportReason = (typeof REPORT_REASONS)[number];

/** What is kept of a game that has ended. No names, chat or characters. */
export interface FinishedGame {
  readonly type: "game";
  /** The one of the game, so it can't be kept twice. */
  readonly id: string;
  readonly endedAt: number;
  readonly rival: "simple" | "friend";
  readonly callMode: boolean;
  readonly language: Language;
  /** With a friend, "person" is any of the two. Null if nobody won. */
  readonly winner: "person" | "rival" | null;
  readonly reason: EndReason;
  readonly turns: number;
}

export interface Report {
  readonly type: "report";
  /** `<game>/<side of who reports>`, so each person can report a game once. */
  readonly id: string;
  readonly reportedAt: number;
  readonly reason: ReportReason | null;
  readonly language: Language;
  /** Encrypted: the nickname of the reported person, and what they wrote in that game. */
  readonly text: string;
}

/** What must last after the game is gone from Redis. */
export type Entry = FinishedGame | Report;

/** Where the entries wait until the archive has them. They get there in the same step that ends the game. */
export interface Outbox {
  /** Any of them, up to a limit. Other servers can receive the same ones. */
  some(): Promise<readonly Entry[]>;
  remove(entry: Entry): Promise<void>;
}

/** What lasts. */
export interface Archive {
  /** Does nothing if it already has it. */
  keep(entry: Entry): Promise<void>;
  /** Deletes the reports from before this moment. */
  forgetReports(before: number): Promise<void>;
}
