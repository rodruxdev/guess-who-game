/** `npm run evals`: how well the AI plays. It costs money, so only the owner runs it. */
import { runEvals } from "./run";

/** With some shells, npm sends us a copy of each Ctrl+C. Two that come this close are the same one. */
const SAME_PRESS_MS = 500;

/** The first Ctrl+C stops the run, and the second one ends the process. The results are always saved whole. */
function onInterrupt(stop: () => void) {
  let first: number | null = null;
  process.on("SIGINT", () => {
    if (first === null) {
      first = performance.now();
      stop();
    } else if (performance.now() - first > SAME_PRESS_MS) {
      process.exit(130);
    }
  });
}

const code = await runEvals({
  args: process.argv.slice(2),
  env: process.env,
  // From the root of the repository, where npm runs the scripts.
  folder: "apps/server/evals",
  print: (line) => console.log(line),
  onInterrupt,
});
// Not `exitCode`: after an unexpected error, other calls could go on and spend money.
process.exit(code);
