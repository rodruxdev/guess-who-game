import { createAnnouncements } from "./announcements";
import { createBudget } from "./budget";
import { createConnection, type Log } from "./connection";
import { createGameStore } from "./gameStore";
import { createLimits } from "./limits";
import { memoryUsed } from "./memory";
import { createOutbox } from "./outbox";
import { createRoomStore } from "./roomStore";
import { createServers } from "./servers";

/** All that the server keeps in Redis. */
export function createRedis(url: string) {
  const commands = createConnection(url, "commands");
  // While a connection listens to announcements, it can't do anything else.
  const listening = createConnection(url, "announcements");
  const both = [commands, listening];
  // Before anything else listens to the connection.
  const { id: serverId, aliveAmong } = createServers(commands.client);

  return {
    /** Of this server, among all that share Redis. */
    serverId,
    aliveAmong,
    /** Doesn't wait for Redis. It tries again by itself, now and whenever a connection is lost. */
    connect: (log: Log) => both.forEach((connection) => connection.connect(log)),
    /** Fails if a connection is lost. It is slow if Redis owes an answer, and it sends nothing. */
    works: () => Promise.all(both.map((connection) => connection.works())),
    /** Waits for the commands that have no answer yet. */
    close: () => Promise.all(both.map(({ client }) => client.close())),
    gameStore: (log: Log) => createGameStore(commands.client, listening.client, log),
    roomStore: (log: Log) => createRoomStore(commands.client, listening.client, log),
    outbox: createOutbox(commands.client),
    limits: createLimits(commands.client),
    memoryUsed: () => memoryUsed(commands.client),
    /** With the date of this clock. */
    budget: (now: () => number) => createBudget(commands.client, now),
    announcements: (log: Log) => createAnnouncements(commands.client, listening.client, log),
  };
}
