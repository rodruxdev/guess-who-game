import { isIP } from "node:net";
import { createClient, ErrorReply } from "redis";

export interface Log {
  info(details: object, message: string): void;
  error(details: object, message: string): void;
}

/** How often the server checks the connection, and how long it waits for the answer. */
const CHECK_MS = 5_000;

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

/** One connection with Redis, which comes back by itself. `use` tells it apart in the logs. */
export function createConnection(url: string, use: string) {
  const client = createClient({
    url,
    // Without a connection, a command fails at once instead of waiting for it.
    disableOfflineQueue: true,
    socket: {
      ...nameIn(url),
      // For a new connection that never answers. The checks keep the good ones from being silent for so long.
      socketTimeout: 2 * CHECK_MS,
      // The default one doesn't try again after that silence.
      reconnectStrategy: (retries) => Math.min(50 * 2 ** retries, 2_000),
    },
  });

  return {
    client,
    /** Doesn't wait for Redis. It tries again by itself, now and whenever the connection is lost. */
    connect(log: Log) {
      let lastReason: string | undefined;
      const lost = (reason?: string) => {
        // Each new try fails too, usually for the same reason.
        if (reason === lastReason) return;
        lastReason = reason;
        log.error({ use, reason }, "Redis doesn't answer");
      };
      const open = () => {
        client.connect().catch(() => {
          // The "error" event has already told it.
        });
      };
      client.on("error", (error: Error) => lost(reasonOf(error)));
      client.on("ready", () => {
        lastReason = undefined;
        log.info({ use }, "Redis is connected");
      });
      open();

      // Redis can disappear without closing the connection. Only a command without an answer shows it.
      setInterval(() => {
        if (!client.isReady) return;
        const limit = setTimeout(() => {
          // It is false while the server stops.
          if (!client.isOpen) return;
          lost("silence");
          client.destroy();
          open();
        }, CHECK_MS);
        client
          .ping()
          .catch(() => undefined)
          .finally(() => clearTimeout(limit));
      }, CHECK_MS);
    },
  };
}

export type Client = ReturnType<typeof createConnection>["client"];
