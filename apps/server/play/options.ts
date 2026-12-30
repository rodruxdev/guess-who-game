import { parseArgs } from "node:util";

/** Where `npm run dev:server` listens. */
const SERVER = "http://127.0.0.1:3000";

/** Fails with one line that says which option is wrong. */
export function readOptions(args: string[]): { server: string; cookieFile: string } {
  const { values } = parseArgs({
    args,
    options: { server: { type: "string", default: SERVER }, as: { type: "string", default: "me" } },
  });
  const address = URL.canParse(values.server) ? new URL(values.server) : null;
  if (!address || !/^https?:$/.test(address.protocol)) {
    throw new Error(`--server must be an address, such as ${SERVER}.`);
  }
  // It is part of the name of a file.
  if (!/^[\w-]{1,30}$/.test(values.as)) {
    throw new Error("--as must have from 1 to 30 letters, numbers, - or _, without accents.");
  }
  // As a browser does, it never shows a server the cookie of another one.
  const cookieFile = `whox-that-${address.host.replace(/\W/g, "-")}-${values.as}`;
  return { server: address.origin, cookieFile };
}
