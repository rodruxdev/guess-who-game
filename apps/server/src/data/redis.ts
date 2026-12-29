import { createAnnouncements } from "./announcements";
import { createConnection, type Log } from "./connection";
import { createGameStore } from "./gameStore";

/** All that the server keeps in Redis. */
export function createRedis(url: string) {
  const commands = createConnection(url, "commands");
  // While a connection listens to announcements, it can't do anything else.
  const listening = createConnection(url, "announcements");
  const both = [commands, listening];

  return {
    /** Doesn't wait for Redis. It tries again by itself, now and whenever a connection is lost. */
    connect: (log: Log) => both.forEach((connection) => connection.connect(log)),
    ping: () => Promise.all(both.map(({ client }) => client.ping())),
    /** Waits for the commands that have no answer yet. */
    close: () => Promise.all(both.map(({ client }) => client.close())),
    gameStore: (log: Log) => createGameStore(commands.client, log),
    announcements: (log: Log) => createAnnouncements(commands.client, listening.client, log),
  };
}
