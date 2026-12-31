import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createRedis } from "../src/data";
import { act, newGames, seen, startedGame } from "../src/games/testing";
import { createGuests } from "../src/players";
import { until } from "./browser";
import { REDIS_URL } from "./servers";

/** Looks at Redis from outside the server. */
async function redisCli(...command: string[]) {
  const { stdout } = await promisify(execFile)("docker", ["compose", "exec", "-T", "redis", "redis-cli", ...command]);
  return stdout.trim();
}

const HOUR = 60 * 60_000;
const OK = { ok: true };
const logs: object[] = [];
const log = { info: () => undefined, error: (details: object) => void logs.push(details) };

/** The parts of a server that share Redis with the others. */
function newServer() {
  const redis = createRedis(REDIS_URL);
  redis.connect(log);
  const store = redis.gameStore(log);
  return { redis, store, games: newGames({ store }).games };
}
const servers = [newServer(), newServer()] as const;
const [one, two] = servers;

beforeAll(() => until(() => Promise.all(servers.map(({ redis }) => redis.ping()))));
afterAll(() => Promise.all(servers.map(({ redis }) => redis.close())));

it("keeps every action when two servers change the same version", async () => {
  const ana = randomUUID();
  const id = await startedGame(one.games, ana, "player");
  const { version } = await seen(one.games, ana, id);

  const replies = await Promise.all(
    [0, 1, 2, 3].map((position) => servers[position % 2]!.games.act(ana, id, { type: "setCard", position, down: true })),
  );

  expect(replies).toEqual([OK, OK, OK, OK]);
  const game = await seen(two.games, ana, id);
  expect(game.version).toBe(version + 4);
  expect(game.view.own.cards.map(({ down }) => down).indexOf(false)).toBe(4);
});

it("goes on after a text with half an emoji", async () => {
  const ana = randomUUID();
  const id = await startedGame(one.games, ana, "player");

  expect(await one.games.act(ana, id, { type: "ask", text: "Do they have long hair? \ud83d" })).toEqual(OK);

  expect(await two.games.leave(ana, id)).toEqual(OK);
  const next = await two.games.start(ana, { language: "en" });
  expect(await one.games.unfinishedGameOf(ana)).toBe(next);
});

it("gives each work to one server, in order of time, until its lease ends", async () => {
  const ids = await Promise.all([1, 2, 3].map(() => one.games.start(randomUUID(), { language: "en" })));
  const [first, second, third] = ids.map((gameId) => ({ type: "end", gameId }) as const);
  // Long before the work of the other tests.
  await one.store.moveWork(second!, 20);
  await one.store.moveWork(first!, 10);
  await one.store.moveWork(third!, 31);

  const taken = await Promise.all(servers.map(({ store }) => store.takeWork(30, 40)));

  expect(taken.filter((list) => list.length > 0)).toEqual([[first, second]]);
  expect(await one.store.takeWork(39, 50)).toEqual([third]);
  // Both leases end at the same moment, so there is no order between them.
  expect(new Set(await two.store.takeWork(40, 50))).toEqual(new Set([first, second]));
  await Promise.all([first, second, third].map((work) => one.store.moveWork(work!, Date.now() + HOUR)));
});

it("forgets the work of a game that is gone, and doesn't create work by moving it", async () => {
  const gone = { type: "end", gameId: await one.games.start(randomUUID(), { language: "en" }) } as const;
  await redisCli("DEL", `game:${gone.gameId}`);
  await one.store.moveWork(gone, 10);

  expect(await one.store.takeWork(30, 40)).toEqual([]);

  await one.store.moveWork(gone, 10);
  expect(await one.store.takeWork(30, 40)).toEqual([]);
});

it("deletes the game and its person a little after 24 hours from the last action", async () => {
  const ana = randomUUID();
  const id = await startedGame(one.games, ana, "player");
  const keys = [`game:${id}`, `person:${ana}`];
  const hoursLeft = async (name: string) => Number(await redisCli("PTTL", name)) / HOUR;
  await Promise.all(keys.map((name) => redisCli("PEXPIRE", name, String(HOUR))));

  await act(one.games, ana, id, { type: "setCard", position: 0, down: true });

  for (const name of keys) {
    expect(await hoursLeft(name)).toBeGreaterThan(24);
    expect(await hoursLeft(name)).toBeLessThan(24.2);
  }
});

it("says that it hears the others again after losing only that connection", async () => {
  const redis = createRedis(REDIS_URL);
  const heard: string[] = [];
  let timesBack = 0;
  redis.announcements.listen({
    gameChanged: (id) => heard.push(id),
    newConnection: () => undefined,
    isBack: () => timesBack++,
  });
  redis.connect(log);
  // Once for each connection.
  await until(() => expect(timesBack).toBe(2));

  await redisCli("CLIENT", "KILL", "TYPE", "pubsub");

  await until(() => expect(timesBack).toBe(3));
  const id = await startedGame(one.games, randomUUID(), "player");
  await until(() => expect(heard.filter((changed) => changed === id)).toHaveLength(1));
  await redis.close();
});

it.each([
  ["another format", (text: string) => text.replace(/"format":\d+/, '"format":999')],
  ["something that isn't a game", () => "SECRET"],
])("ends a game saved with %s: it is deleted, and the log has only a code", async (_what, change) => {
  const ana = randomUUID();
  const id = await one.games.start(ana, { language: "en" });
  const saved = await redisCli("GET", `game:${id}`);
  expect(saved).toMatch(/^1 \{"format":\d+,/);
  await redisCli("SET", `game:${id}`, change(saved));
  logs.length = 0;

  expect(await two.games.watch(ana, id)).toEqual({ ok: false, error: { code: "game_not_found" } });

  expect(logs).toEqual([{ reason: "game_not_readable" }]);
  expect(await redisCli("EXISTS", `game:${id}`)).toBe("0");
  expect(await one.games.unfinishedGameOf(ana)).toBeNull();
  await one.games.start(ana, { language: "en" });
});

it("never has the secret of a person", async () => {
  const { person, setCookie } = createGuests().enter(undefined, false);
  const id = await one.games.start(person.id, { language: "en" });
  const secret = /guest=([^;]+)/.exec(setCookie)![1]!;

  const everything = [await redisCli("KEYS", "*"), await redisCli("GET", `game:${id}`)].join("\n");

  expect(everything).toContain(person.id);
  expect(everything).not.toContain(secret);
});
