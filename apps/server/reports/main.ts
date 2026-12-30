/** `npm run reports`: what people reported in the last 30 days, for the owner of the game. */
import { runReports } from "./run";

process.exitCode = await runReports({
  env: process.env,
  // From the root of the repository, where npm runs the scripts.
  tables: "apps/server/migrations",
  print: (line) => console.log(line),
});
