import { randomInt } from "node:crypto";
import { createAvatarAdapter } from "@whox-that/core/characters";
import { createScriptedRival } from "@whox-that/core/rival";
import { readConfig } from "./config";
import { createRedis } from "./data";
import { createCards, createGames } from "./games";
import { addGames, createApp } from "./http";
import { createGuests } from "./players";
import { createRooms, newCode } from "./rooms";
import { createSockets } from "./sockets";
import { atMost, createStop } from "./stop";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function configOrExit() {
  try {
    return readConfig(process.env);
  } catch (error) {
    return fail((error as Error).message);
  }
}

const RANDOM_VALUES = 2 ** 32;

const config = configOrExit();
const redis = createRedis(config.redisUrl);
const app = createApp({ logLevel: config.logLevel, parts: { redis: redis.ping } });
const players = createGuests();
const shared = {
  now: Date.now,
  // With Math.random, a player could work out the rival's character from the order of the cards.
  random: () => randomInt(RANDOM_VALUES) / RANDOM_VALUES,
  log: app.log,
};
const cards = createCards({ adapter: createAvatarAdapter(), ...shared });
const games = createGames({
  store: redis.gameStore(app.log),
  rival: createScriptedRival(),
  cards,
  ...shared,
});
const rooms = createRooms({
  store: redis.roomStore(app.log),
  cards,
  newCode,
  aliveAmong: redis.aliveAmong,
  ...shared,
});
addGames(app, { games, rooms, players });
const sockets = createSockets({
  server: app.server,
  serverId: redis.serverId,
  games,
  rooms,
  players,
  announcements: redis.announcements(app.log),
  log: app.log,
});

const stop = createStop(
  [
    // Before the app, which cuts the sockets when it closes.
    atMost(1_000, () => Promise.all([games.stop(), rooms.stop(), sockets.close()])),
    () => app.close(),
    atMost(1_000, redis.close),
  ],
  app.log,
  (code) => process.exit(code),
);
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

redis.connect(app.log);
games.run();
rooms.run();
try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  fail(`The server can't listen on HOST and PORT (${(error as { code?: string }).code}).`);
}
