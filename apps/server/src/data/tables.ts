import { index, integer, sqliteTable, type SQLiteColumnBuilderBase, text } from "drizzle-orm/sqlite-core";
import type { Entry, FinishedGame, Report } from "../records";

// After a change here or in accountTables.ts, `npm run tables` writes the SQL that makes the same change in a real
// database.

/**
 * A field of an entry without a column here fails the type check. The ones of the AI have their own names, and
 * the accounts of a game only go to their totals.
 */
type ColumnsOf<Kind extends Entry> = Record<Exclude<keyof Kind, "type" | "ai" | "accounts">, SQLiteColumnBuilderBase>;

type Ai = NonNullable<FinishedGame["ai"]>;
/** Such as `aiCalls` for `calls`. */
type ColumnsOfAi = Record<`ai${Capitalize<keyof Ai>}`, SQLiteColumnBuilderBase>;

export const finishedGames = sqliteTable("finished_games", {
  id: text("id").primaryKey(),
  endedAt: integer("ended_at").notNull(),
  rival: text("rival").$type<FinishedGame["rival"]>().notNull(),
  callMode: integer("call_mode", { mode: "boolean" }).notNull(),
  language: text("language").$type<NonNullable<FinishedGame["language"]>>(),
  winner: text("winner").$type<NonNullable<FinishedGame["winner"]>>(),
  reason: text("reason").$type<FinishedGame["reason"]>().notNull(),
  turns: integer("turns").notNull(),
  // Null if the AI didn't play.
  aiModel: text("ai_model"),
  aiPromptVersion: text("ai_prompt_version"),
  aiCalls: integer("ai_calls"),
  aiFailures: integer("ai_failures"),
  aiInputTokens: integer("ai_input_tokens"),
  aiOutputTokens: integer("ai_output_tokens"),
  // In millionths of a dollar.
  aiCost: integer("ai_cost"),
  aiSimpleTookOver: integer("ai_simple_took_over", { mode: "boolean" }),
} satisfies ColumnsOf<FinishedGame> & ColumnsOfAi);

export const reports = sqliteTable(
  "reports",
  {
    id: text("id").primaryKey(),
    reportedAt: integer("reported_at").notNull(),
    reason: text("reason").$type<NonNullable<Report["reason"]>>(),
    language: text("language").$type<Report["language"]>().notNull(),
    text: text("text").notNull(),
  } satisfies ColumnsOf<Report>,
  // To find the old ones without reading them all.
  ({ reportedAt }) => [index("reports_reported_at").on(reportedAt)],
);
