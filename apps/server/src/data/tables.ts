import { index, integer, sqliteTable, type SQLiteColumnBuilderBase, text } from "drizzle-orm/sqlite-core";
import type { Entry, FinishedGame, Report } from "../records";

// After a change here, `npm run tables` writes the SQL that makes the same change in a real database.

/** A field of an entry without a column here fails the type check. */
type ColumnsOf<Kind extends Entry> = Record<Exclude<keyof Kind, "type">, SQLiteColumnBuilderBase>;

export const finishedGames = sqliteTable("finished_games", {
  id: text("id").primaryKey(),
  endedAt: integer("ended_at").notNull(),
  rival: text("rival").$type<FinishedGame["rival"]>().notNull(),
  callMode: integer("call_mode", { mode: "boolean" }).notNull(),
  language: text("language").$type<FinishedGame["language"]>().notNull(),
  winner: text("winner").$type<NonNullable<FinishedGame["winner"]>>(),
  reason: text("reason").$type<FinishedGame["reason"]>().notNull(),
  turns: integer("turns").notNull(),
} satisfies ColumnsOf<FinishedGame>);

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
