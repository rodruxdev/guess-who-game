import { isIP } from "node:net";
import { createClient, ErrorReply } from "redis";

export interface Log {
  info(details: object, message: string): void;
  error(details: object, message: string): void;
}

/** Without an answer for so long, a connection is lost. */
const ANSWER_MS = 5_000;
/**
 * A connection that has sent nothing for so long asks something. Redis can disappear without closing it, and only a
 * command without an answer shows that. Not more often, because some services charge each command.
 */
const QUIET_MS = 30_000;
/** How often the server looks if that time is over. This sends nothing. */
const TICK_MS = 5_000;

/** Only the code. The rest of the text may repeat what the server sent, such as the password. */
export function reasonOf(error: Error & { code?: string }) {
  if (error instanceof ErrorReply) return error.message.split(" ", 1)[0];
  return error.code ?? error.constructor.name;
}

/**
 * With `rediss:`, the name of the server. Many databases online share one address, and this says which one it is.
 * Neither the client nor Node send it by themselves.
 */
function nameIn(url: string) {
  const { protocol, hostname } = new URL(url);
  const isName = protocol === "rediss:" && !hostname.startsWith("[") && isIP(hostname) === 0;
  return isName ? ({ tls: true, servername: hostname } as const) : {};
}

/** The same object, where `look` sees each promise that its methods give. */
const seen = <Service extends object>(service: Service, look: (given: Promise<unknown>) => void): Service =>
  new Proxy(service, {
    get(target, name) {
      const value: unknown = Reflect.get(target, name);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        // With the real object as `this`.
        const given: unknown = Reflect.apply(value, target, args);
        if (given instanceof Promise) look(given);
        return given;
      };
    },
  });

/** One connection with Redis, which comes back by itself. `use` tells it apart in the logs. */
export function createConnection(url: string, use: string) {
  const real = createClient({
    url,
    // Without a connection, a command fails at once instead of waiting for it.
    disableOfflineQueue: true,
    socket: {
      ...nameIn(url),
      // For a new connection that never answers. A good one is never silent for so long.
      socketTimeout: QUIET_MS + 2 * TICK_MS,
      // The default one doesn't try again after that silence.
      reconnectStrategy: (retries) => Math.min(50 * 2 ** retries, 2_000),
    },
  });
  /** The answers that Redis owes. */
  const waiting = new Set<Promise<unknown>>();
  let askedAt = 0;
  let lost: (reason?: string) => void = () => undefined;

  const open = () => {
    real.connect().catch(() => {
      // The "error" event has already told it.
    });
  };

  const client = seen(real, (answer) => {
    askedAt = performance.now();
    const limit = setTimeout(() => {
      // It is false while the server stops.
      if (!real.isOpen) return;
      lost("silence");
      real.destroy();
      open();
    }, ANSWER_MS);
    const forget = () => {
      clearTimeout(limit);
      waiting.delete(answer);
    };
    waiting.add(answer);
    answer.then(forget, forget);
  });

  return {
    client,
    /** Fails if there is no connection now. If Redis owes some answers, it waits for them. It sends nothing. */
    async works(): Promise<void> {
      await Promise.allSettled(waiting);
      if (!real.isReady) throw new Error("There is no connection");
    },
    /** Doesn't wait for Redis. It tries again by itself, now and whenever the connection is lost. */
    connect(log: Log) {
      let lastReason: string | undefined;
      lost = (reason) => {
        // Each new try fails too, usually for the same reason.
        if (reason === lastReason) return;
        lastReason = reason;
        log.error({ use, reason }, "Redis doesn't answer");
      };
      real.on("error", (error: Error) => lost(reasonOf(error)));
      real.on("ready", () => {
        lastReason = undefined;
        log.info({ use }, "Redis is connected");
      });
      open();

      setInterval(() => {
        if (!real.isReady || performance.now() - askedAt < QUIET_MS) return;
        client.ping().catch(() => undefined);
      }, TICK_MS);
    },
  };
}

export type Client = ReturnType<typeof createConnection>["client"];
