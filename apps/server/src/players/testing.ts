import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { signInReplySchema } from "@whox-that/core/protocol";
import { afterEach } from "vitest";
import { createArchive } from "../data";
import { rowsIn, tablesIn } from "../data/testing";
import { type AccountsOptions, createAccounts } from "./accounts";

export const PUBLIC_URL = "https://game.test";
const TABLES = join(import.meta.dirname, "../../migrations");

const ends: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

/** What the browser keeps after an answer. A cookie without a value was deleted. */
export const cookiesOf = ({ headers }: Response) =>
  headers
    .getSetCookie()
    .map((setCookie) => setCookie.split(";", 1)[0]!)
    .filter((cookie) => !cookie.endsWith("="))
    .join("; ");

/** The header of a browser that has all of these. */
export const together = (...cookies: string[]) => cookies.filter((part) => part !== "").join("; ");

/** The same cookies when the one that saves asking SQLite is over. */
export const withoutCache = (cookies: string) =>
  cookies
    .split("; ")
    .filter((cookie) => !cookie.includes("session_data"))
    .join("; ");

/** The email "ana@example.com", or the ending of any other one, in a text of `readable`. */
export const REAL_EMAIL = /ana@|example\.com/;
/** What is there in its place. */
export const EMAIL_CODE = /^[0-9a-f]{64}@code\.invalid$/;

/** All that somebody could read in a text, in lower case. Cookies and tokens have parts in base64. */
export const readable = (text: string) =>
  text.replace(/[\w+/-]{16,}/g, (part) => `${part} ${Buffer.from(part, "base64url").toString("latin1")}`).toLowerCase();

/** The accounts of a server with a new SQLite. The emails stay in `sent`. */
export async function newAccounts(options: Partial<AccountsOptions> = {}) {
  const folder = await mkdtemp(join(tmpdir(), "whox-that-accounts-"));
  const url = pathToFileURL(join(folder, "test.db")).href;
  const archive = createArchive({ url, tables: TABLES });
  ends.push(
    () => rm(folder, { recursive: true }),
    () => archive.close(),
  );
  const sent: { email: string; link: string; language: string }[] = [];
  const logs: object[] = [];
  const say = (details: object, message: string) => void logs.push({ ...details, message });
  const accounts = createAccounts({
    database: archive.accounts,
    publicUrl: PUBLIC_URL,
    secret: randomBytes(32).toString("base64"),
    emailKey: randomBytes(32),
    google: null,
    github: null,
    sendLink: (email, link, language) => Promise.resolve(void sent.push({ email, link, language })),
    handOver: () => Promise.resolve(),
    forgetTotals: archive.forgetTotals,
    log: { info: say, error: say },
    ...options,
  });

  const post = (path: string, body: object, cookie = "", origin = PUBLIC_URL) =>
    accounts.handle({ method: "POST", url: `/api/auth/${path}`, headers: { cookie, origin }, body });

  /** Goes to an address of the server, as a browser does with a link. */
  function open(link: string, cookie = "", language = "en") {
    const { pathname, search } = new URL(link);
    const headers = { cookie, "accept-language": language };
    return accounts.handle({ method: "GET", url: pathname + search, headers, body: {} });
  }

  /** Returns the link, and the cookies that the browser gets when it asks. */
  async function ask(email: string, cookie?: string, origin?: string) {
    const goBack = { callbackURL: "/play", errorCallbackURL: "/play" };
    const response = await post("sign-in/magic-link", { email, ...goBack, metadata: { language: "es" } }, cookie, origin);
    return { link: sent.at(-1)!.link, cookies: cookiesOf(response), response };
  }

  /** Starts the trip to Google or GitHub, and gives the way back, with a code. */
  async function leaveFor(provider: "google" | "github", cookie = "") {
    const response = await post("sign-in/social", { provider, callbackURL: "/play", errorCallbackURL: "/play" }, cookie);
    const { url: trip } = signInReplySchema.parse(await response.json());
    const state = new URL(trip).searchParams.get("state");
    const wayBack = `${PUBLIC_URL}/api/auth/callback/${provider}?code=SECRET-CODE&state=${state}`;
    return { trip, wayBack, cookies: together(cookie, cookiesOf(response)) };
  }

  return {
    accounts,
    archive,
    sent,
    logs,
    post,
    open,
    ask,
    leaveFor,
    /** Asks for a link and opens it in the same browser. Returns the cookies of the session. */
    signIn: async (email: string, cookie = "") => {
      const { link, cookies } = await ask(email, cookie);
      return cookiesOf(await open(link, together(cookie, cookies)));
    },
    /** Goes to Google or GitHub and comes back in the same browser. */
    signInWith: async (provider: "google" | "github", cookie?: string) => {
      const { trip, wayBack, cookies } = await leaveFor(provider, cookie);
      return { trip, back: await open(wayBack, cookies) };
    },
    /** Looks at the file without the archive. */
    rowsOf: (table: string) => rowsIn(url, table),
    /** All that every table has. */
    tables: () => tablesIn(url),
  };
}
