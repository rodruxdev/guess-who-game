/** `npm run reports`: the answers of the AI that people reported in the last 30 days, for the owner of the game. */
import { runReports } from "./run";

process.exitCode = await runReports({ env: process.env, print: (line) => console.log(line) });
