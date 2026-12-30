/**
 * The variables of the server that have no default, for work on one computer. Importing this file is enough:
 * `npm run dev:server`, `npm run reports` and `npm run test:server` do it. What the environment has wins.
 *
 * Nothing here is secret, and everybody can read this key. A server on the internet needs its own.
 */
process.env.DATABASE_URL ??= new URL("../apps/server/whox-that.db", import.meta.url).href;
/** compose.yaml has the same one, in base64. */
process.env.REPORTS_KEY ??= Buffer.from("not-secret-only-for-development!").toString("base64");
