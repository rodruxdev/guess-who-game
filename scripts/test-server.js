/**
 * `npm run test:server`: the built server as a real process, with a real Redis and a real SQLite.
 * Extra arguments go to Vitest.
 */
import { runWithStores } from "./stores.js";

const vitest = ["vitest", "run", "--root", "apps/server", "--dir", "apps/server/test", "--no-file-parallelism"];
await runWithStores(["npm", "run", "build", "--workspace=@whox-that/server"], ["npx", ...vitest, ...process.argv.slice(2)]);
