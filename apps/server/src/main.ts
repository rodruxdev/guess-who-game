import { hkdfSync, randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createAvatarAdapter } from "@whox-that/core/characters";
import type { Reply } from "@whox-that/core/protocol";
import { createScriptedRival } from "@whox-that/core/rival";
import { type AiCall, createModerator, createOpenAiRival, DEFAULT_MODEL } from "./ai";
import { readConfig } from "./config";
import { createArchive, createRedis } from "./data";
import { createCards, createGames, type NewAi } from "./games";
import { addAccounts, addGames, createApp, createIsFull, createPlaces } from "./http";
import { createExporters, createMonitor } from "./monitoring";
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
/** The same places from the folder of this file, src, and from the one of the built server, dist. */
const TABLES = fileURLToPath(new URL("../migrations", import.meta.url));
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

const config = configOrExit();
const exporters = config.monitoring && createExporters(config.monitoring.endpoint, config.monitoring.headers);
const monitor = createMonitor({ exporters, version });
const { count } = monitor;
const redis = monitor.watch("redis", createRedis(config.redisUrl));
const sqlite = createArchive({ url: config.databaseUrl, tables: TABLES });
const archive = monitor.watch("sqlite", sqlite);
const app = createApp({
  logLevel: config.logLevel,
  logTo: monitor.logTo,
  proxies: config.proxies,
  parts: { redis: redis.ping },
  openRequest: monitor.request,
});
/** Another key from the same secret for each use, so one never tells anything about the others. */
const keyFor = (use: string) => Buffer.from(hkdfSync("sha256", config.reportsKey, "", use, 32));
const recorder = createRecorder({ outbox: redis.outbox, archive, now: Date.now, log: app.log });
const shared = {
  now: Date.now,
  // With Math.random, a player could work out the rival's character from the order of the cards.
  random: () => randomInt(RANDOM_VALUES) / RANDOM_VALUES,
  log: app.log,
};
const deliver: typeof recorder.deliver = (entries) => {
  count.finished(entries);
  recorder.deliver(entries);
};
const countLost = (type: "game" | "room") => ({
  save: (isSaved: boolean) => {
    if (!isSaved) count.saveLost(type);
  },
});
/** Only what went well. */
const ifOk = (add: () => void) => (reply: Reply) => {
  if (reply.ok) add();
};
/** All that uses OpenAI, or null without a key. */
const openAi = config.openAiKey === null ? null : { apiKey: config.openAiKey, baseURL: config.openAiUrl };
if (!openAi) app.log.warn("There is no OPENAI_API_KEY: nobody checks if a message is offensive, and the AI doesn't play");
const adapter = createAvatarAdapter();
const { name: series } = await adapter.loadSet();
const newAi: NewAi | null =
  openAi &&
  (({ reserve, onCall }) => {
    const countedCall = (call: AiCall) => {
      count.aiCall(call);
      onCall(call);
    };
    return monitor.watch("rival", createOpenAiRival({ ...openAi, series, reserve, onCall: countedCall }));
  });
if (newAi) count.aiStarts(DEFAULT_MODEL);
/** In millionths of a dollar. */
const aiDaily = Math.round(config.aiDailyUsd * 1_000_000);
const budget = redis.budget(Date.now);
const cards = createCards({ adapter, ...shared });
const games = monitor.after(
  createGames({
    store: monitor.after(redis.gameStore(app.log), countLost("game")),
    rival: monitor.watch("rival", createScriptedRival()),
    ai: newAi,
    budget,
    aiLimits: { newGames: aiDaily, calls: 2 * aiDaily },
    giveBack: (countedIn) => redis.limits.giveBack(countedIn),
    cards,
    deliver,
    newReport: createAnswerReporter(config.reportsKey),
    ...shared,
  }),
  { start: (_id, _personId, { opponent = "simple" }) => count.gameStarted(opponent) },
);
const rooms = monitor.after(
  createRooms({
    store: monitor.after(redis.roomStore(app.log), countLost("room")),
    cards,
    newCode,
    mayBeOffensive: monitor.moderator((fetch) =>
      openAi ? createModerator({ ...openAi, log: app.log, fetch }) : () => Promise.resolve(false),
    ),
    aliveAmong: redis.aliveAmong,
    deliver,
    newReport: createReporter(config.reportsKey),
    ...shared,
  }),
  { create: count.roomCreated, join: ifOk(count.roomJoined), start: ifOk(() => count.gameStarted("friend")) },
);
const places = createPlaces({ games, rooms });
/** Unlike the date, nobody can move it back, and then a person would wait for too long. */
const steadyNow = () => performance.now();
const { publicUrl, google, github, email } = config;
/** Null if there is no way to sign in, and then everyone is a guest. */
const accounts =
  google || github || email
    ? createAccounts({
        // Without measuring it: Better Auth looks inside of this object.
        database: sqlite.accounts,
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
addGames(app, {
  games,
  rooms,
  places,
  signIn: accounts?.ways ?? [],
  totalsOf: archive.totalsOf,
  isFull: createIsFull({ memoryUsed: redis.memoryUsed, now: steadyNow, log: app.log }),
  now: Date.now,
  ...limiting,
});
const sockets = createSockets({
  server: app.server,
  serverId: redis.serverId,
  games,
  rooms,
  players,
  proxies: config.proxies,
  announcements: redis.announcements(app.log),
  now: steadyNow,
  log: app.log,
  measure: monitor.message,
});
monitor.observe({
  connections: sockets.count,
  outbox: redis.outbox.count,
  redisMemory: redis.memoryUsed,
  ...(newAi && aiDaily > 0 && { aiBudget: async () => (await budget.spent()) / aiDaily }),
});

const stop = createStop(
  [
    // Before the app, which cuts the sockets when it closes.
    atMost(1_000, () => Promise.all([games.stop(), rooms.stop(), sockets.close()])),
    () => app.close(),
    // After the last thing that can end a game. The recorder still needs Redis.
    atMost(1_000, () => recorder.stop().then(redis.close)),
    archive.close,
    // What the steps before have written also goes.
    monitor.stop,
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
  app.log.info({ port: config.port }, "The server is listening");
} catch (error) {
  fail(`The server can't listen on HOST and PORT (${(error as { code?: string }).code}).`);
}
