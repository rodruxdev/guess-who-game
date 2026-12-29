import { setTimeout as wait } from "node:timers/promises";
import { createClient, ErrorReply } from "redis";

interface Log {
  info(message: string): void;
  error(details: object, message: string): void;
}

/** How often the server checks the connection, and how long it waits for the answer. */
const CHECK_MS = 5_000;
/** Time to close the connection cleanly when the server stops. */
const CLOSE_MS = 1_000;

/** Only the code. The rest of the text may repeat what the server sent, such as the password. */
function reasonOf(error: Error & { code?: string }) {
  if (error instanceof ErrorReply) return error.message.split(" ", 1)[0];
  return error.code ?? error.constructor.name;
}

export function createRedis(url: string) {
  const client = createClient({
    url,
    // Without a connection, a command fails at once instead of waiting for it.
    disableOfflineQueue: true,
    socket: {
      // For a new connection that never answers. The checks keep the good ones from being silent for so long.
      socketTimeout: 2 * CHECK_MS,
      // The default one doesn't try again after that silence.
      reconnectStrategy: (retries) => Math.min(50 * 2 ** retries, 2_000),
    },
  });

  return {
    /** Doesn't wait for Redis. It tries again by itself, now and whenever the connection is lost. */
    connect(log: Log) {
      let isLost = false;
      const lost = (reason?: string) => {
        // Each new try fails too.
        if (isLost) return;
        isLost = true;
        log.error({ reason }, "Redis doesn't answer");
      };
      const open = () => {
        client.connect().catch(() => {
          // The "error" event has already told it.
        });
      };
      client.on("error", (error: Error) => lost(reasonOf(error)));
      client.on("ready", () => {
        isLost = false;
        log.info("Redis is connected");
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
    ping: () => client.ping(),
    /** Waits a moment for the commands that have no answer yet. The end of the process drops the rest. */
    close: () => Promise.race([client.close(), wait(CLOSE_MS)]),
  };
}
