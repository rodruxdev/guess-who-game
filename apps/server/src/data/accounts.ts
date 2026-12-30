import type { Client, InStatement, ResultSet } from "@libsql/client";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { eq, lt, notInArray, sql } from "drizzle-orm";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import type { FinishedGame, Totals } from "../records";
import { accounts, providers, sessions, totals, verifications } from "./accountTables";
import { finishedGames } from "./tables";

const NOTHING = { wins: 0, losses: 0, draws: 0 };

/** For Better Auth, with the names that it gives to the tables. It only needs to run one query at a time. */
export const createAccountsDatabase = (execute: (statement: InStatement) => Promise<ResultSet>) =>
  drizzleAdapter(drizzle({ client: { execute } as Client }), {
    provider: "sqlite",
    schema: { user: accounts, session: sessions, account: providers, verification: verifications },
  });

/**
 * One query for each account that played. It changes nothing if the line of the game is already there, or if the
 * account was deleted. So it goes before that line, in the same step.
 */
export const addToTotals = (database: LibSQLDatabase, { id, rival, accounts: played = [] }: FinishedGame) =>
  played.map(({ account, result }) => {
    const [win, loss, draw] = (["win", "loss", "draw"] as const).map((each) => Number(result === each));
    return database
      .insert(totals)
      .select(
        sql`select ${account}, ${rival}, ${win}, ${loss}, ${draw}
          where exists (select 1 from ${accounts} where ${accounts.id} = ${account})
          and not exists (select 1 from ${finishedGames} where ${finishedGames.id} = ${id})`,
      )
      .onConflictDoUpdate({
        target: [totals.accountId, totals.rival],
        set: {
          wins: sql`${totals.wins} + excluded.wins`,
          losses: sql`${totals.losses} + excluded.losses`,
          draws: sql`${totals.draws} + excluded.draws`,
        },
      });
  });

export async function readTotals(database: LibSQLDatabase, accountId: string): Promise<Totals> {
  const rows = await database.select().from(totals).where(eq(totals.accountId, accountId));
  const of = (kind: FinishedGame["rival"]) => {
    const { wins, losses, draws } = rows.find(({ rival }) => rival === kind) ?? NOTHING;
    return { wins, losses, draws };
  };
  return { simple: of("simple"), ai: of("ai"), friend: of("friend") };
}

export const deleteTotals = (database: LibSQLDatabase, accountId: string) =>
  database.delete(totals).where(eq(totals.accountId, accountId));

/** Better Auth only deletes the ones that somebody uses again. Also the totals that lost their account. */
export async function deleteOldSessions(database: LibSQLDatabase, now: Date): Promise<void> {
  await database.delete(sessions).where(lt(sessions.expiresAt, now));
  await database.delete(verifications).where(lt(verifications.expiresAt, now));
  await database.delete(totals).where(notInArray(totals.accountId, database.select({ id: accounts.id }).from(accounts)));
}
