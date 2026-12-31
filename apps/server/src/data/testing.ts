import { type Client, createClient } from "@libsql/client";

/** Uses the file of a database without the archive. */
export async function inFile<Result>(url: string, work: (client: Client) => Promise<Result>): Promise<Result> {
  const client = createClient({ url });
  try {
    return await work(client);
  } finally {
    client.close();
  }
}

/** All that a table has. */
export const rowsIn = (url: string, table: string) =>
  inFile(url, async (client) => (await client.execute(`SELECT * FROM ${table}`)).rows.map((row) => ({ ...row })));

/** All that every table has, by the name of the table. */
export async function tablesIn(url: string) {
  const { rows } = await inFile(url, (client) => client.execute("SELECT name FROM sqlite_master WHERE type = 'table'"));
  const names = rows.map(({ name }) => name as string);
  const tables = names.map(async (name) => [name, await rowsIn(url, name)] as const);
  return Object.fromEntries(await Promise.all(tables));
}
