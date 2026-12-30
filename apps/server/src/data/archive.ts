import { type Client, createClient } from "@libsql/client";
import { desc, DrizzleQueryError, lt } from "drizzle-orm";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import type { Archive, FinishedGame, Report, Totals } from "../records";
import { addToTotals, createAccountsDatabase, deleteOldSessions, deleteTotals, readTotals } from "./accounts";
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
  /** For Better Auth. Its first query opens the database too. */
  readonly accounts: ReturnType<typeof createAccountsDatabase>;
  readonly totalsOf: (accountId: string) => Promise<Totals>;
  readonly forgetTotals: (accountId: string) => Promise<void>;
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

/**
 * The columns of a finished game. The ones of the AI stay null if it didn't play. Drizzle ignores what has no
 * column, such as the accounts.
 */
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
      await run<unknown>((database) => {
        if (entry.type === "report") return database.insert(reports).values(entry).onConflictDoNothing();
        const line = database.insert(finishedGames).values(rowOf(entry)).onConflictDoNothing();
        const [first, ...others] = addToTotals(database, entry);
        // All of it or nothing, and the line at the end, because it tells the others that the game is already counted.
        return first ? database.batch([first, ...others, line]) : line;
      });
    },

    async forgetReports(before) {
      await run((database) => database.delete(reports).where(lt(reports.reportedAt, before)));
    },

    forgetSessions: (now) => run((database) => deleteOldSessions(database, new Date(now))),

    accounts: createAccountsDatabase((statement) => inTime(ready().then(() => client!.execute(statement)))),

    totalsOf: (accountId) => run((database) => readTotals(database, accountId)),

    async forgetTotals(accountId) {
      await run((database) => deleteTotals(database, accountId));
    },

    async reports() {
      const rows = await run((database) => database.select().from(reports).orderBy(desc(reports.reportedAt)));
      return rows.map((row) => ({ type: "report", ...row }));
    },

    close: () => Promise.resolve(client?.close()),
  };
}
