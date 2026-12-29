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

const environmentSchema = z.object({
  PORT: z.string().refine(isPort, "must be a number from 1 to 65535").transform(Number).default(3000),
  HOST: z.string().min(1, "must be an address, such as 127.0.0.1").default("127.0.0.1"),
  REDIS_URL: z
    .string()
    .refine(isRedisUrl, "must be an address, such as redis://127.0.0.1:6379")
    .default("redis://127.0.0.1:6379"),
  LOG_LEVEL: z.enum(LOG_LEVELS, `must be one of these: ${LOG_LEVELS.join(", ")}`).default("info"),
});

/** Fails with the names of the wrong variables. Never with their values, because some are secrets. */
export function readConfig(environment: Record<string, string | undefined>) {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    throw new Error(result.error.issues.map(({ path, message }) => `${path.join(".")} ${message}.`).join("\n"));
  }
  const { PORT, HOST, REDIS_URL, LOG_LEVEL } = result.data;
  return { port: PORT, host: HOST, redisUrl: REDIS_URL, logLevel: LOG_LEVEL };
}
