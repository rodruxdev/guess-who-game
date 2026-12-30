import type { EndReason } from "@whox-that/core/game";
import type { REPORT_REASONS } from "@whox-that/core/protocol";
import type { Language } from "@whox-that/core/shared";

export type ReportReason = (typeof REPORT_REASONS)[number];

/** What the AI did in a game, only in numbers. */
export interface AiNumbers {
  readonly model: string;
  /** Of the prompts. */
  readonly promptVersion: string;
  /** The requests to OpenAI. */
  readonly calls: number;
  /** The calls that gave nothing useful. */
  readonly failures: number;
  /** Without the calls where OpenAI didn't say it. */
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** In millionths of a dollar. If OpenAI didn't say it, the most that the call could cost. */
  readonly cost: number;
}

/** What is kept of a game that has ended. No names, chat or characters. */
export interface FinishedGame {
  readonly type: "game";
  /** The one of the game, so it can't be kept twice. */
  readonly id: string;
  readonly endedAt: number;
  readonly rival: "simple" | "ai" | "friend";
  readonly callMode: boolean;
  readonly language: Language;
  /** With a friend, "person" is any of the two. Null if nobody won. */
  readonly winner: "person" | "rival" | null;
  readonly reason: EndReason;
  readonly turns: number;
  /** Only if the AI played. */
  readonly ai?: AiNumbers & {
    /** The AI stopped, and the person went on with the simple rival. */
    readonly simpleTookOver: boolean;
  };
}

export interface Report {
  readonly type: "report";
  /** `<game>/<side of who reports>` for a friend, and `<game>/<message>` for an answer, so each one is there once. */
  readonly id: string;
  readonly reportedAt: number;
  readonly reason: ReportReason | null;
  readonly language: Language;
  /** Encrypted: one of the contents of reports.ts. */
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
