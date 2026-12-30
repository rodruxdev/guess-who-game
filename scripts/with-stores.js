/** `node scripts/with-stores.js <command>`: the browser tests use it, on a computer and in CI. */
import { runWithStores } from "./stores.js";

await runWithStores(process.argv.slice(2));
