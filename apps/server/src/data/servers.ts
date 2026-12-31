import { randomUUID } from "node:crypto";
import type { Client } from "./connection";

/** A server that doesn't say anything for so long isn't running. */
const ALIVE_SECONDS = 45;
/** This also shows that Redis answers, so the connection for the commands needs no other check. */
const RENEW_MS = 30_000;

const serverKey = (id: string) => `server:${id}`;

/** Each server has a key while it runs, so the others know if it dies. */
export function createServers(redis: Client) {
  const id = randomUUID();
  let next: NodeJS.Timeout | undefined;

  function renew() {
    clearTimeout(next);
    // It must not keep the process running by itself.
    next = setTimeout(renew, RENEW_MS).unref();
    redis.set(serverKey(id), "", { expiration: { type: "EX", value: ALIVE_SECONDS } }).catch(() => {
      // Without Redis. It is repeated when it comes back.
    });
  }
  // The key may be lost after a long time without Redis. This is the first command of each connection, so
  // the others come when this server counts as alive again.
  redis.on("ready", renew);

  return {
    id,
    /** The ones of these servers that are still running. This one always is, so it doesn't ask for itself. */
    aliveAmong: async (servers: readonly string[]): Promise<ReadonlySet<string>> => {
      const others = servers.filter((server) => server !== id);
      const keys = others.length === 0 ? [] : await redis.mGet(others.map(serverKey));
      const gone = new Set(others.filter((_server, index) => keys[index] === null));
      return new Set(servers.filter((server) => !gone.has(server)));
    },
  };
}
