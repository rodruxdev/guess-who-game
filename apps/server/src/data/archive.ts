import { type Client, createClient } from "@libsql/client";
import { desc, DrizzleQueryError, lt } from "drizzle-orm";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import type { Archive, FinishedGame, Report } from "../records";
import { finishedGames, reports } from "./tables";

/** How long to wait while another process writes in the same file. Meanwhile, this whole process does nothing else. */
const BUSY_MS = 1_000;
/** A hosted database that doesn't answer in this time has failed. What it still does later changes nothing. */
const ANSWER_MS = 10_000;

interface ArchiveOptions {
  /** A file or a hosted database. */
  readonly url: string;
  /** The folder with the SQL that creates and changes the tables. Without it, they stay as they are. */
  readonly tables?: string;
}

interface SqliteArchive extends Archive {
  /** The newest one first. */
  readonly reports: () => Promise<readonly Report[]>;
  /** A query that is still running fails. */
  readonly close: () => Promise<void>;
}

function inTime<Result>(work: Promise<Result>): Promise<Result> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("SQLite didn't answer")), ANSWER_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** The columns of a finished game. The ones of the AI stay null if it didn't play. */
const rowOf = ({ ai, ...game }: FinishedGame): typeof finishedGames.$inferInsert => ({
  ...game,
  ...(ai && {
    aiModel: ai.model,
    aiPromptVersion: ai.promptVersion,
    aiCalls: ai.calls,
    aiFailures: ai.failures,
    aiInputTokens: ai.inputTokens,
    aiOutputTokens: ai.outputTokens,
    aiCost: ai.cost,
    aiSimpleTookOver: ai.simpleTookOver,
  }),
});

/** What lasts, in SQLite. It opens the database for the first query, so a server can start without it. */
export function createArchive({ url, tables }: ArchiveOptions): SqliteArchive {
  let client: Client | undefined;
  let opening: Promise<LibSQLDatabase> | undefined;

  async function open() {
    // For a file, this already fails if it can't be opened.
    const opened = (client ??= createClient({ url, timeout: BUSY_MS }));
    const database = drizzle({ client: opened });
    if (tables === undefined) return database;
    const prepare = async () => {
      // So a process can read while another one writes. The file itself remembers it.
      if (opened.protocol === "file") await opened.execute("PRAGMA journal_mode = WAL");
      await migrate(database, { migrationsFolder: tables });
    };
    // If another server does it at the same moment, this one fails. The second time, everything is already done.
    await prepare().catch(prepare);
    return database;
  }

  /** The same one for all the queries. After a failure, the next query tries again. */
  const ready = () =>
    (opening ??= inTime(open()).catch((error: unknown) => {
      opening = undefined;
      throw error;
    }));

  async function run<Result>(query: (database: LibSQLDatabase) => Promise<Result>): Promise<Result> {
    try {
      return await inTime(query(await ready()));
    } catch (error) {
      // The error of Drizzle repeats the values of the query, and hides the code that says what happened.
      throw error instanceof DrizzleQueryError && error.cause ? error.cause : error;
    }
  }

  return {
    async keep(entry) {
      await run<unknown>((database) =>
        entry.type === "game"
          ? database.insert(finishedGames).values(rowOf(entry)).onConflictDoNothing()
          : database.insert(reports).values(entry).onConflictDoNothing(),
      );
    },

    async forgetReports(before) {
      await run((database) => database.delete(reports).where(lt(reports.reportedAt, before)));
    },

    async reports() {
      const rows = await run((database) => database.select().from(reports).orderBy(desc(reports.reportedAt)));
      return rows.map((row) => ({ type: "report", ...row }));
    },

    close: () => Promise.resolve(client?.close()),
  };
}
