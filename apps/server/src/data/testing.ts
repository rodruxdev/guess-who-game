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
