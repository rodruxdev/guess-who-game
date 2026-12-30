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

const DATABASE_MESSAGE = "must be an address, such as file:whox-that.db or libsql://database.example";
const KEY_MESSAGE = "must be 32 random bytes in base64, such as the ones of `openssl rand -base64 32`";

const environmentSchema = z.object({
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
  // compose.yaml gives an empty one when there is none.
  OPENAI_API_KEY: z
    .string()
    .trim()
    .default("")
    .transform((key) => key || null),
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

const configSchema = environmentSchema.refine(
  ({ OTEL_EXPORTER_OTLP_ENDPOINT: endpoint, OTEL_EXPORTER_OTLP_HEADERS: headers }) =>
    !isInClear(endpoint) || Object.keys(headers).length === 0,
  { path: ["OTEL_EXPORTER_OTLP_ENDPOINT"], message: "must start with https:, because the headers are a secret" },
);

/** Fails with the names of the wrong variables. Never with their values, because some are secrets. */
export function readConfig(environment: Record<string, string | undefined>) {
  const result = configSchema.safeParse(environment);
  if (!result.success) {
    throw new Error(result.error.issues.map(({ path, message }) => `${path.join(".")} ${message}.`).join("\n"));
  }
  const { PORT, HOST, REDIS_URL, LOG_LEVEL, DATABASE_URL, REPORTS_KEY, PROXIES, ...others } = result.data;
  const { OTEL_EXPORTER_OTLP_ENDPOINT: endpoint, OTEL_EXPORTER_OTLP_HEADERS: headers, ...ai } = others;
  return {
    port: PORT,
    host: HOST,
    redisUrl: REDIS_URL,
    logLevel: LOG_LEVEL,
    databaseUrl: DATABASE_URL,
    reportsKey: REPORTS_KEY,
    openAiKey: ai.OPENAI_API_KEY,
    openAiUrl: ai.OPENAI_BASE_URL,
    /** For the whole app, in UTC. */
    aiDailyUsd: ai.AI_DAILY_USD,
    proxies: PROXIES,
    monitoring: endpoint === "" ? null : { endpoint, headers },
  };
}
