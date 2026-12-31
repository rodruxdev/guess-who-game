import { validateHeaderName, validateHeaderValue } from "node:http";
import { z } from "zod";

const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

const isPort = (text: string) => /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= 65_535;

/** Checks all that the Redis client reads from the address. */
function isRedisUrl(text: string) {
  try {
    const { protocol, hostname, username, password, pathname } = new URL(text);
    decodeURIComponent(username);
    decodeURIComponent(password);
    return /^rediss?:$/.test(protocol) && hostname !== "" && /^\/?\d*$/.test(pathname);
  } catch {
    return false;
  }
}

/** Checks all that the SQLite client reads from the address. It would only fail later, when the server already runs. */
function isDatabaseUrl(text: string) {
  try {
    const { protocol, username, password, hostname, pathname, search, searchParams, hash } = new URL(text);
    decodeURIComponent(pathname + search);
    if (username + password + hash !== "") return false;
    if ([...searchParams.keys()].some((name) => name !== "authToken")) return false;
    // With "file://data/x.db" instead of "file:/data/x.db", "data" would be the name of a computer.
    if (protocol === "file:") return hostname === "" && !pathname.endsWith("/");
    return /^(libsql|https):$/.test(protocol) && hostname !== "";
  } catch {
    return false;
  }
}

const isMonitoringUrl = (text: string) =>
  URL.canParse(text) && /^https?:$/.test(new URL(text).protocol) && !/[?#]/.test(text);

/** Such as "Authorization=Basic%20abc", with a comma between two of them. Null if one of them can't be sent. */
function headersIn(text: string): Record<string, string> | null {
  try {
    const pairs = text
      .split(",")
      .filter((pair) => pair.trim() !== "")
      .map((pair): [string, string] => {
        const [name = "", ...value] = pair.split("=");
        return [name.trim(), decodeURIComponent(value.join("=").trim())];
      });
    for (const [name, value] of pairs) {
      validateHeaderName(name);
      validateHeaderValue(name, value);
    }
    return pairs.every(([, value]) => value !== "") ? Object.fromEntries(pairs) : null;
  } catch {
    return null;
  }
}

/** The key of OpenAI goes there, so only this computer can be without encryption. */
function isOpenAiUrl(text: string) {
  if (!URL.canParse(text)) return false;
  const { protocol, hostname, username, password, search, hash } = new URL(text);
  if (username + password + search + hash !== "") return false;
  return protocol === "https:" || (protocol === "http:" && hostname === "127.0.0.1");
}

const isHere = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1";

/** Somebody could read on the way what goes to this address. */
const isInClear = (address: string) =>
  address.startsWith("http:") && URL.canParse(address) && !isHere(new URL(address).hostname);

/** Cookies and links go there, so only this computer can be without encryption. The game must be at its root. */
function isPublicUrl(text: string) {
  if (!URL.canParse(text)) return false;
  const { protocol, hostname, origin } = new URL(text);
  if (text !== origin && text !== `${origin}/`) return false;
  return protocol === "https:" || (protocol === "http:" && isHere(hostname));
}

/** Emails and a password go there, so only this computer can be without encryption. */
function isEmailUrl(text: string) {
  try {
    const { protocol, hostname, username, password, pathname, search, hash } = new URL(text);
    decodeURIComponent(username);
    decodeURIComponent(password);
    if (hostname === "" || pathname.length > 1 || search + hash !== "") return false;
    return protocol === "smtps:" || (protocol === "smtp:" && isHere(hostname));
  } catch {
    return false;
  }
}

/** Such as "game@example.com" or "The game <game@example.com>". */
const isSender = (text: string) => /^([^<>\r\n]*<[^\s<>@]+@[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+)$/.test(text);

/** compose.yaml gives an empty one when there is none. */
const optional = (isRight: (text: string) => boolean, message: string) =>
  z
    .string()
    .trim()
    .default("")
    .refine((text) => text === "" || isRight(text), message)
    .transform((text) => text || null);
const optionalText = () => optional(() => true, "");

/** Each way to sign in needs both of its variables. */
const PAIRS = [
  ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"],
  ["EMAIL_URL", "EMAIL_FROM"],
] as const;

/** The one of scripts/development.js and compose.yaml. It also signs the sessions, and everybody can read it. */
const DEVELOPMENT_KEY = "not-secret-only-for-development!";

const DATABASE_MESSAGE = "must be an address, such as file:whox-that.db or libsql://database.example";
const KEY_MESSAGE = "must be 32 random bytes in base64, such as the ones of `openssl rand -base64 32`";

const variablesSchema = z.object({
  // The image of Docker has "production".
  NODE_ENV: z.string().optional(),
  PORT: z.string().refine(isPort, "must be a number from 1 to 65535").transform(Number).default(3000),
  HOST: z.string().min(1, "must be an address, such as 127.0.0.1").default("127.0.0.1"),
  REDIS_URL: z
    .string()
    .refine(isRedisUrl, "must be an address, such as redis://127.0.0.1:6379")
    .default("redis://127.0.0.1:6379"),
  LOG_LEVEL: z.enum(LOG_LEVELS, `must be one of these: ${LOG_LEVELS.join(", ")}`).default("info"),
  // Without a default, so no server can lose its data or use a key that everybody knows without noticing it.
  DATABASE_URL: z.string(DATABASE_MESSAGE).refine(isDatabaseUrl, DATABASE_MESSAGE),
  REPORTS_KEY: z
    .string(KEY_MESSAGE)
    .regex(/^[A-Za-z0-9+/]{43}=$/, KEY_MESSAGE)
    .transform((text) => Buffer.from(text, "base64")),
  OPENAI_API_KEY: optionalText(),
  // Without this, the library of OpenAI would read the same variable by itself, and accept anything.
  OPENAI_BASE_URL: z
    .string()
    .refine(isOpenAiUrl, "must be an address, such as https://api.openai.com/v1")
    .default("https://api.openai.com/v1"),
  AI_DAILY_USD: z
    .string()
    .regex(/^\d{1,4}(\.\d{1,6})?$/, "must be an amount of dollars, such as 0.16")
    .transform(Number)
    .default(0.16),
  PROXIES: z.string().regex(/^\d$/, "must be a number from 0 to 9").transform(Number).default(0),
  PUBLIC_URL: optional(isPublicUrl, "must be an address without a path, such as https://game.example"),
  GOOGLE_CLIENT_ID: optionalText(),
  GOOGLE_CLIENT_SECRET: optionalText(),
  GITHUB_CLIENT_ID: optionalText(),
  GITHUB_CLIENT_SECRET: optionalText(),
  EMAIL_URL: optional(isEmailUrl, "must be an address, such as smtps://user:password@smtp.example"),
  EMAIL_FROM: optional(isSender, "must be an email address, such as game@example.com"),
  // The standard names, as Grafana gives them. The first one can also be empty, for the same reason as the key.
  OTEL_EXPORTER_OTLP_ENDPOINT: z
    .string()
    .trim()
    .refine((text) => text === "" || isMonitoringUrl(text), "must be an address, such as https://otlp.example/otlp")
    .default(""),
  OTEL_EXPORTER_OTLP_HEADERS: z
    .string()
    .refine((text) => headersIn(text) !== null, "must be headers, such as Authorization=Basic%20abc")
    .transform((text) => headersIn(text) ?? {})
    .default({}),
});

const environmentSchema = variablesSchema.superRefine((variables, context) => {
  for (const pair of PAIRS) {
    const missing = pair.filter((name) => variables[name] === null);
    if (missing.length !== 1) continue;
    const other = pair.find((name) => name !== missing[0]);
    context.addIssue({ code: "custom", path: missing, message: `must be there too, because ${other} is there` });
  }
  const { NODE_ENV, PUBLIC_URL, REPORTS_KEY } = variables;
  // This also runs with a wrong address, which has its own message. Without any, only production is taken for the internet.
  const isPublic = PUBLIC_URL
    ? URL.canParse(PUBLIC_URL) && !isHere(new URL(PUBLIC_URL).hostname)
    : NODE_ENV === "production";
  if (isPublic && REPORTS_KEY.toString() === DEVELOPMENT_KEY) {
    const message =
      "must be a new one on the internet, because everybody can read the one for development. " +
      "On your computer, write PUBLIC_URL, such as http://localhost:3000";
    context.addIssue({ code: "custom", path: ["REPORTS_KEY"], message });
  }
  const { OTEL_EXPORTER_OTLP_ENDPOINT: endpoint, OTEL_EXPORTER_OTLP_HEADERS: headers } = variables;
  if (isInClear(endpoint) && Object.keys(headers).length > 0) {
    const message = "must start with https:, because the headers are a secret";
    context.addIssue({ code: "custom", path: ["OTEL_EXPORTER_OTLP_ENDPOINT"], message });
  }
});

/** Null without both. */
const appOf = (clientId: string | null, clientSecret: string | null) =>
  clientId !== null && clientSecret !== null ? { clientId, clientSecret } : null;

/** Fails with the names of the wrong variables. Never with their values, because some are secrets. */
export function readConfig(environment: Record<string, string | undefined>) {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    throw new Error(result.error.issues.map(({ path, message }) => `${path.join(".")} ${message}.`).join("\n"));
  }
  const { PORT, HOST, REDIS_URL, LOG_LEVEL, DATABASE_URL, REPORTS_KEY, PROXIES, ...others } = result.data;
  const { OTEL_EXPORTER_OTLP_ENDPOINT: endpoint, OTEL_EXPORTER_OTLP_HEADERS: headers } = others;
  return {
    port: PORT,
    host: HOST,
    redisUrl: REDIS_URL,
    logLevel: LOG_LEVEL,
    databaseUrl: DATABASE_URL,
    reportsKey: REPORTS_KEY,
    openAiKey: others.OPENAI_API_KEY,
    openAiUrl: others.OPENAI_BASE_URL,
    /** For the whole app, in UTC. */
    aiDailyUsd: others.AI_DAILY_USD,
    proxies: PROXIES,
    /** The address that people see, without a bar at the end. */
    publicUrl: new URL(others.PUBLIC_URL ?? `http://localhost:${PORT}`).origin,
    /** The ways to sign in. Each one is null if it isn't configured. */
    google: appOf(others.GOOGLE_CLIENT_ID, others.GOOGLE_CLIENT_SECRET),
    github: appOf(others.GITHUB_CLIENT_ID, others.GITHUB_CLIENT_SECRET),
    email:
      others.EMAIL_URL !== null && others.EMAIL_FROM !== null ? { url: others.EMAIL_URL, from: others.EMAIL_FROM } : null,
    monitoring: endpoint === "" ? null : { endpoint, headers },
  };
}
