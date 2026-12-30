import { hkdfSync, randomInt } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createAvatarAdapter } from "@whox-that/core/characters";
import { createScriptedRival } from "@whox-that/core/rival";
import { createModerator, createOpenAiRival } from "./ai";
import { readConfig } from "./config";
import { createArchive, createRedis } from "./data";
import { createCards, createGames, type NewAi } from "./games";
import { addAccounts, addGames, createApp, createPlaces } from "./http";
import { createAccounts, createEmailSender, createPlayers } from "./players";
import { createAnswerReporter, createRecorder, createReporter } from "./records";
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
/** The same place from the folder of this file, src, and from the one of the built server, dist. */
const TABLES = fileURLToPath(new URL("../migrations", import.meta.url));

const config = configOrExit();
const redis = createRedis(config.redisUrl);
const archive = createArchive({ url: config.databaseUrl, tables: TABLES });
const app = createApp({ logLevel: config.logLevel, proxies: config.proxies, parts: { redis: redis.ping } });
/** Another key from the same secret for each use, so one never tells anything about the others. */
const keyFor = (use: string) => Buffer.from(hkdfSync("sha256", config.reportsKey, "", use, 32));
const recorder = createRecorder({ outbox: redis.outbox, archive, now: Date.now, log: app.log });
const shared = {
  now: Date.now,
  // With Math.random, a player could work out the rival's character from the order of the cards.
  random: () => randomInt(RANDOM_VALUES) / RANDOM_VALUES,
  log: app.log,
};
const { deliver } = recorder;
/** All that uses OpenAI, or null without a key. */
const openAi = config.openAiKey === null ? null : { apiKey: config.openAiKey, baseURL: config.openAiUrl };
if (!openAi) app.log.warn("There is no OPENAI_API_KEY: nobody checks if a message is offensive, and the AI doesn't play");
const adapter = createAvatarAdapter();
const { name: series } = await adapter.loadSet();
const newAi: NewAi | null = openAi && ((onCall) => createOpenAiRival({ ...openAi, series, onCall }));
/** In millionths of a dollar. */
const aiDaily = Math.round(config.aiDailyUsd * 1_000_000);
const cards = createCards({ adapter, ...shared });
const games = createGames({
  store: redis.gameStore(app.log),
  rival: createScriptedRival(),
  ai: newAi,
  budget: redis.budget(Date.now),
  aiLimits: { newGames: aiDaily, calls: 2 * aiDaily },
  cards,
  deliver,
  newReport: createAnswerReporter(config.reportsKey),
  ...shared,
});
const rooms = createRooms({
  store: redis.roomStore(app.log),
  cards,
  newCode,
  mayBeOffensive: openAi ? createModerator({ ...openAi, log: app.log }) : () => Promise.resolve(false),
  aliveAmong: redis.aliveAmong,
  deliver,
  newReport: createReporter(config.reportsKey),
  ...shared,
});
const places = createPlaces({ games, rooms });
const { publicUrl, google, github, email } = config;
/** Null if there is no way to sign in, and then everyone is a guest. */
const accounts =
  google || github || email
    ? createAccounts({
        database: archive.accounts,
        publicUrl,
        secret: keyFor("accounts").toString("base64"),
        google,
        github,
        sendLink: email && createEmailSender(email),
        handOver: places.handOver,
        forgetTotals: archive.forgetTotals,
        log: app.log,
      })
    : null;
const players = createPlayers(accounts);
const limiting = { players, limits: redis.limits, networksKey: keyFor("networks") };
if (accounts) addAccounts(app, { accounts, ...limiting });
addGames(app, { games, rooms, places, signIn: accounts?.ways ?? [], totalsOf: archive.totalsOf, ...limiting });
const sockets = createSockets({
  server: app.server,
  serverId: redis.serverId,
  games,
  rooms,
  players,
  announcements: redis.announcements(app.log),
  // Unlike the date, nobody can move it back, and then a person would wait for too long.
  now: () => performance.now(),
  log: app.log,
});

const stop = createStop(
  [
    // Before the app, which cuts the sockets when it closes.
    atMost(1_000, () => Promise.all([games.stop(), rooms.stop(), sockets.close()])),
    () => app.close(),
    // After the last thing that can end a game. The recorder still needs Redis.
    atMost(1_000, () => recorder.stop().then(redis.close)),
    archive.close,
  ],
  app.log,
  (code) => process.exit(code),
);
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

redis.connect(app.log);
games.run();
rooms.run();
recorder.run();
try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  fail(`The server can't listen on HOST and PORT (${(error as { code?: string }).code}).`);
}
