/** `npm run evals`: how well the AI plays. It costs money, so only the owner runs it. */
import { runEvals } from "./run";

process.exitCode = await runEvals({
  args: process.argv.slice(2),
  env: process.env,
  // From the root of the repository, where npm runs the scripts.
  folder: "apps/server/evals",
  print: (line) => console.log(line),
});
