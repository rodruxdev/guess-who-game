import { defineConfig } from "drizzle-kit";

/** For `npm run tables`, which compares the tables with the last migration and writes the next one. */
export default defineConfig({
  dialect: "sqlite",
  schema: ["./src/data/tables.ts", "./src/data/accountTables.ts"],
  out: "./migrations",
});
