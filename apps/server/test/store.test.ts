import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRedis } from "../src/data";
import { act, newGames, seen, startedGame } from "../src/games/testing";
import { enterAsGuest } from "../src/players";
import { personOfAccount } from "../src/records";
import { newRooms } from "../src/rooms/testing";
import { until } from "./browser";
import { REDIS_URL, redisCable, redisCli } from "./servers";

const HOUR = 60 * 60_000;
const OK = { ok: true };
const logs: object[] = [];
const log = { info: () => undefined, error: (details: object) => void logs.push(details) };

/** The parts of a server that share Redis with the others. */
function newServer() {
  const redis = createRedis(REDIS_URL);
  redis.connect(log);
  const store = redis.gameStore(log);
  const roomStore = redis.roomStore(log);
  const { rooms } = newRooms({ store: roomStore, aliveAmong: redis.aliveAmong });
  return { redis, store, games: newGames({ store }).games, roomStore, rooms };
}
const servers = [newServer(), newServer()] as const;
const [one, two] = servers;

beforeAll(() => until(() => Promise.all(servers.map(({ redis }) => redis.works()))));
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
  const [first, second, third] = ids.map((id) => ({ type: "end", id }) as const);
  // Long before the work of the other tests.
  await one.store.moveWork(second!, 20);
  await one.store.moveWork(first!, 10);
  await one.store.moveWork(third!, 31);

  const taken = await Promise.all(servers.map(({ store }) => store.takeWork(30, 40)));

  // Both servers know when to look again.
  const byLength = taken.toSorted((a, b) => a.work.length - b.work.length);
  expect(byLength).toEqual([{ work: [], nextDue: 31 }, { work: [first, second], nextDue: 31 }]);
  expect(await one.store.takeWork(39, 50)).toEqual({ work: [third], nextDue: 40 });
  // Both leases end at the same moment, so there is no order between them.
  const again = await two.store.takeWork(40, 45);
  expect(new Set(again.work)).toEqual(new Set([first, second]));
  // Its own lease ends before the one of the third.
  expect(again.nextDue).toBe(45);
  await Promise.all([first, second, third].map((work) => one.store.moveWork(work!, Date.now() + HOUR)));
});

it("forgets the work of a game that is gone, and doesn't create work by moving it", async () => {
  const gone = { type: "end", id: await one.games.start(randomUUID(), { language: "en" }) } as const;
  await redisCli("DEL", `game:${gone.id}`);
  await one.store.moveWork(gone, 10);

  expect((await one.store.takeWork(30, 40)).work).toEqual([]);

  expect(await redisCli("ZSCORE", "work:game", `end:${gone.id}`)).toBe("");
  await one.store.moveWork(gone, 10);
  expect(await redisCli("ZSCORE", "work:game", `end:${gone.id}`)).toBe("");
});

it("takes 100 at most, and the rest is due at once", async () => {
  const each = (command: string) => redisCli("EVAL", `for i = 1, 101 do ${command} end`, "0");
  await each("redis.call('SET', 'game:many' .. i, '', 'EX', 60) redis.call('ZADD', 'work:game', i, 'end:many' .. i)");

  const [most, rest] = [await one.store.takeWork(200, 300), await two.store.takeWork(200, 300)];

  expect([most.work.length, most.nextDue]).toEqual([100, 101]);
  expect(rest).toEqual({ work: [{ type: "end", id: "many101" }], nextDue: 300 });
  await each("redis.call('ZREM', 'work:game', 'end:many' .. i)");
});

it("tells every server only the work that is due before all the rest, and 0 when it hears again", async () => {
  const [first, second] = [1, 2].map(() => randomUUID());
  const works = await Promise.all(
    [first!, second!].map(async (ana) => ({ type: "end", id: await one.games.start(ana, { language: "en" }) }) as const),
  );
  const redis = createRedis(REDIS_URL);
  const heard: number[] = [];
  redis.gameStore(log).onSoonerWork((due) => heard.push(due));
  redis.connect(log);
  await until(() => expect(heard).toEqual([0]));

  await one.store.moveWork(works[0]!, 20);
  await one.store.moveWork(works[1]!, 30);
  const game = (await two.store.load(works[1]!.id))!;
  const plan = { deleteAt: Date.now() + HOUR, work: { end: 10 } };
  expect(await two.store.save({ ...game, version: game.version + 1 }, plan)).toBe(true);

  await until(() => expect(heard).toEqual([0, 20, 10]));
  await redisCli("CLIENT", "KILL", "TYPE", "pubsub");
  await until(() => expect(heard).toEqual([0, 20, 10, 0]));
  await Promise.all(works.map((work) => one.store.moveWork(work, Date.now() + HOUR)));
  await redis.close();
});

it("saves a new game only if its person is still where they were", async () => {
  const ana = randomUUID();
  const first = await one.games.start(ana, { language: "en" });
  const place = { type: "game", id: first } as const;
  expect(await two.store.placeOf(ana)).toEqual(place);
  const another = { ...(await one.store.load(first))!, id: randomUUID() };
  const plan = { deleteAt: Date.now() + HOUR, work: {} };

  expect(await two.store.create(another, null, plan)).toBe(false);
  expect(await two.store.create(another, { ...place, type: "room" }, plan)).toBe(false);
  expect(await two.store.load(another.id)).toBeNull();
  expect(await two.store.placeOf(ana)).toEqual(place);

  expect(await two.store.create(another, place, plan)).toBe(true);
  expect(await one.store.placeOf(ana)).toEqual({ type: "game", id: another.id });
});

it("deletes the game and its person a little after 24 hours from the last action, or 1 hour after the end", async () => {
  const ana = randomUUID();
  const id = await startedGame(one.games, ana, "player");
  const keys = [`game:${id}`, `place:${ana}`];
  const hoursLeft = async (name: string) => Number(await redisCli("PTTL", name)) / HOUR;
  await Promise.all(keys.map((name) => redisCli("PEXPIRE", name, String(HOUR))));

  await act(one.games, ana, id, { type: "setCard", position: 0, down: true });

  for (const name of keys) {
    expect(await hoursLeft(name)).toBeGreaterThan(24);
    expect(await hoursLeft(name)).toBeLessThan(24.2);
  }

  expect(await one.games.leave(ana, id)).toEqual(OK);

  for (const name of keys) {
    expect(await hoursLeft(name)).toBeGreaterThan(0.9);
    expect(await hoursLeft(name)).toBeLessThanOrEqual(1);
  }
});

it("deletes a game without a chosen character much earlier, and nothing is left of it", async () => {
  const ana = randomUUID();
  const id = await one.games.start(ana, { language: "en" });
  const keys = [`game:${id}`, `place:${ana}`];
  const minutesLeft = async (name: string) => Number(await redisCli("PTTL", name)) / 60_000;
  for (const name of keys) expect(Math.round(await minutesLeft(name))).toBe(40);

  expect(await two.games.leave(ana, id)).toEqual(OK);

  for (const name of keys) {
    expect(await minutesLeft(name)).toBeGreaterThan(0.9);
    expect(await minutesLeft(name)).toBeLessThanOrEqual(1);
  }
  for (const work of ["end", "rival"]) expect(await redisCli("ZSCORE", "work:game", `${work}:${id}`)).toBe("");
  expect(await redisCli("HEXISTS", "outbox", `game:${id}`)).toBe("0");
});

it("knows how much memory of Redis is used, only if it has a maximum and tells it", async () => {
  const [, most] = (await redisCli("CONFIG", "GET", "maxmemory")).split("\n");
  const user = ["ACL", "SETUSER", "silent"];
  await redisCli(...user, "on", ">SECRET", "~*", "&*", "+@all", "-info");
  const redis = createRedis(REDIS_URL.replace("//", "//silent:SECRET@"));
  redis.connect(log);
  await until(() => redis.works());
  try {
    const used = (await one.redis.memoryUsed())!;
    expect(used).toBeGreaterThan(0.01);
    expect(used).toBeLessThan(0.8);
    await redisCli("CONFIG", "SET", "maxmemory", String(Math.round((Number(most) * used) / 0.9)));
    expect(await one.redis.memoryUsed()).toBeGreaterThan(0.8);
    await redisCli("CONFIG", "SET", "maxmemory", "0");
    expect(await one.redis.memoryUsed()).toBeNull();
  } finally {
    await redisCli("CONFIG", "SET", "maxmemory", most!);
  }
  expect(await redis.memoryUsed()).toBeNull();
  await redis.close();
  await redisCli("ACL", "DELUSER", "silent");
});

it("counts together what several servers let a person do, until the time of the first one ends", async () => {
  const [name, other] = [randomUUID(), randomUUID()];
  const key = `limit:${name}`;
  const take = () => Promise.all(servers.map(({ redis }) => redis.limits.take({ name, max: 3, seconds: 600 })));

  expect(await take()).toEqual([true, true]);
  expect(Number(await redisCli("TTL", key))).toBeGreaterThan(590);
  await redisCli("EXPIRE", key, "60");
  expect((await take()).toSorted()).toEqual([false, true]);
  expect(await take()).toEqual([false, false]);
  expect(await one.redis.limits.take({ name: other, max: 3, seconds: 600 })).toBe(true);

  // It doesn't start again, however many are refused.
  expect(Number(await redisCli("TTL", key))).toBeLessThanOrEqual(60);
  await redisCli("PEXPIRE", key, "1");
  await until(async () => expect(await redisCli("EXISTS", key)).toBe("0"));
  expect(await take()).toEqual([true, true]);
});

it("counts in all the counters or in none, and only one server gets the last one, also after giving it back", async () => {
  const names = [randomUUID(), randomUUID()] as const;
  const counters = [
    { name: names[0], max: 3, seconds: 600 },
    { name: names[1], max: 2, seconds: 900 },
  ];
  const used = () => Promise.all(names.map((name) => two.redis.limits.used(name)));
  const secondsLeft = async (name: string) => Number(await redisCli("TTL", `limit:${name}`));
  const bothTake = () => Promise.all(servers.map(({ redis }) => redis.limits.take(...counters)));
  expect(await used()).toEqual([0, 0]);
  expect(await one.redis.limits.take(...counters)).toBe(true);

  expect((await bothTake()).toSorted()).toEqual([false, true]);
  expect(await used()).toEqual([2, 2]);

  await one.redis.limits.giveBack(names);
  expect(await used()).toEqual([1, 1]);
  expect(await secondsLeft(names[0])).toBeGreaterThan(560);
  expect(await secondsLeft(names[0])).toBeLessThanOrEqual(600);
  expect(await secondsLeft(names[1])).toBeGreaterThan(860);
  expect((await bothTake()).toSorted()).toEqual([false, true]);
});

it("gives nothing back to a counter that is empty or whose time is over", async () => {
  const [empty, over] = [randomUUID(), randomUUID()];
  await one.redis.limits.take({ name: empty, max: 1, seconds: 600 });

  for (const { redis } of servers) await redis.limits.giveBack([empty, over]);

  expect(await one.redis.limits.used(empty)).toBe(0);
  expect(await redisCli("EXISTS", `limit:${over}`)).toBe("0");
  expect(await one.redis.limits.take({ name: empty, max: 1, seconds: 600 })).toBe(true);
  expect(await one.redis.limits.take({ name: empty, max: 1, seconds: 600 })).toBe(false);
});

it("reserves money for the AI in several servers without going over the limit, by the day in UTC", async () => {
  // Days that no other test uses.
  let time = Date.UTC(2001, 0, 1, 23, 59);
  const budgets = [one.redis.budget(() => time), two.redis.budget(() => time)] as const;
  const [first, second] = budgets;
  const key = "ai:spent:2001-01-01";
  expect(await first.spent()).toBe(0);

  // 20 tries at the same moment, and there is money for 3.
  const reserves = await Promise.all(Array.from({ length: 20 }, (_, index) => budgets[index % 2]!.reserve(30, 100)));

  const got = reserves.flatMap(({ reserve }) => reserve ?? []);
  expect(got).toHaveLength(3);
  // Each one learns the total with its own reserve, and the refused ones the total as it is.
  expect(reserves.flatMap(({ total, reserve }) => (reserve ? total : [])).sort()).toEqual([30, 60, 90]);
  expect(new Set(reserves.flatMap(({ total, reserve }) => (reserve ? [] : total)))).toEqual(new Set([90]));
  expect(await Promise.all(budgets.map((budget) => budget.spent()))).toEqual([90, 90]);
  expect(await second.reserve(11, 100)).toEqual({ total: 90, reserve: null });
  expect(await second.reserve(10, 100)).toMatchObject({ total: 100, reserve: {} });
  expect(Number(await redisCli("TTL", key))).toBeGreaterThan(2 * 24 * 60 * 60);

  // The tries end on the next day, with a small cost, none, and more than expected.
  time = Date.UTC(2001, 0, 2);
  await Promise.all([got[0]!.settle(5), got[1]!.settle(0), got[2]!.settle(31)]);
  expect(await second.spent()).toBe(0);
  expect(await redisCli("GET", key)).toBe(String(5 + 0 + 31 + 10));
  expect(Number(await redisCli("TTL", key))).toBeGreaterThan(2 * 24 * 60 * 60);
});

it("adds the whole cost of a try whose reserve was lost with Redis", async () => {
  const budget = one.redis.budget(() => Date.UTC(2001, 0, 4));
  const { reserve } = await budget.reserve(30, 100);
  await redisCli("DEL", "ai:spent:2001-01-04");

  await reserve!.settle(5);

  expect(await budget.spent()).toBe(5);
  expect(Number(await redisCli("TTL", "ai:spent:2001-01-04"))).toBeGreaterThan(0);
});

it("knows nothing of the money without Redis, and what it couldn't settle stays reserved", async () => {
  const cable = await redisCable();
  const redis = createRedis(cable.url);
  redis.connect(log);
  await until(() => redis.works());
  const budget = redis.budget(() => Date.UTC(2001, 0, 3));
  const { reserve } = await budget.reserve(30, 100);

  cable.cut();
  await expect(reserve!.settle(1)).rejects.toThrow();
  await expect(budget.reserve(30, 100)).rejects.toThrow();
  await expect(budget.spent()).rejects.toThrow();
  await cable.join();

  await until(async () => expect(await budget.spent()).toBe(30));
  await redis.close();
  cable.cut();
});

it("says that it hears the others again after losing only that connection", async () => {
  const redis = createRedis(REDIS_URL);
  const heard: string[] = [];
  let timesBack = 0;
  redis.announcements(log).listen({
    changed: ({ type, id }) => heard.push(`${type}:${id}`),
    closed: () => undefined,
    connected: () => undefined,
    isBack: () => timesBack++,
  });
  redis.connect(log);
  // Once for each connection.
  await until(() => expect(timesBack).toBe(2));

  await redisCli("CLIENT", "KILL", "TYPE", "pubsub");

  await until(() => expect(timesBack).toBe(3));
  const id = await startedGame(one.games, randomUUID(), "player");
  await until(() => expect(heard.filter((name) => name === `game:${id}`)).toHaveLength(1));
  await redis.close();
});

it("tells every server when a connection arrived, by the clock of Redis", async () => {
  const redis = createRedis(REDIS_URL);
  const announcements = redis.announcements(log);
  const heard: object[] = [];
  let timesBack = 0;
  announcements.listen({
    changed: () => undefined,
    closed: () => undefined,
    connected: (arrival) => heard.push(arrival),
    isBack: () => timesBack++,
  });
  redis.connect(log);
  await until(() => expect(timesBack).toBe(2));

  const [first, second] = await Promise.all([announcements.now(), announcements.now()]);
  const arrival = { personId: randomUUID(), connectionId: "socket", at: second };
  await announcements.connected(arrival);

  expect(first).toBeLessThanOrEqual(second);
  await until(() => expect(heard).toContainEqual(arrival));
  await redis.close();
});

it("says that Redis refused the announcements, and tries again after a pause", async () => {
  const user = ["ACL", "SETUSER", "deaf"];
  await redisCli(...user, "on", ">SECRET", "~*", "+@all", "resetchannels");
  const redis = createRedis(REDIS_URL.replace("//", "//deaf:SECRET@"));
  const refusals: object[] = [];
  let timesBack = 0;
  redis
    .announcements({ info: () => undefined, error: (details) => void refusals.push(details) })
    .listen({
      changed: () => undefined,
      closed: () => undefined,
      connected: () => undefined,
      isBack: () => timesBack++,
    });
  redis.connect(log);

  await until(() => expect(refusals).toEqual([{ reason: "NOPERM" }]));
  // Only the connection for the commands.
  expect(timesBack).toBe(1);
  await redisCli(...user, "allchannels");
  await until(() => expect(timesBack).toBe(2));

  await redis.close();
  await redisCli("ACL", "DELUSER", "deaf");
}, 15_000);

it.each([
  ["another format", (text: string) => text.replace(/"format":\d+/, '"format":999')],
  ["something that isn't a game", () => "SECRET"],
])("leaves alone what was saved as %s, as if it didn't exist, and the log has only a code", async (_what, change) => {
  const ana = randomUUID();
  const id = await one.games.start(ana, { language: "en" });
  const saved = await redisCli("GET", `game:${id}`);
  expect(saved).toMatch(/^1 \{"format":\d+,/);
  const unreadable = change(saved);
  await redisCli("SET", `game:${id}`, unreadable, "KEEPTTL");
  logs.length = 0;

  expect(await two.games.watch(ana, id)).toEqual({ ok: false, error: { code: "game_not_found" } });

  expect(logs).toEqual([{ reason: "game_not_readable" }]);
  expect(await one.games.unfinishedGameOf(ana)).toBeNull();
  // The person can still play another one.
  const next = await one.games.start(ana, { language: "en" });
  expect(await one.games.unfinishedGameOf(ana)).toBe(next);
  expect(await redisCli("GET", `game:${id}`)).toBe(unreadable);
  // It still has its time, so Redis deletes it by itself if no other server can read it.
  expect(Number(await redisCli("PTTL", `game:${id}`))).toBeGreaterThan(0);
});

const NEW_ROOM = { timerMinutes: null, callMode: false, nickname: null } as const;
const ROOM_NOT_FOUND = { ok: false, error: { code: "room_not_found" } };

/** Two people who have just entered a new room. */
async function twoFriends() {
  const [ana, ben] = [randomUUID(), randomUUID()];
  const code = await one.rooms.create(ana, NEW_ROOM);
  expect(await two.rooms.join(ben, code, "lynx")).toEqual(OK);
  return { ana, ben, code, place: { type: "room", id: code } as const };
}

it("saves a room as the place of who creates it and of who joins, with its next look", async () => {
  const { ana, ben, code, place } = await twoFriends();

  expect(await one.roomStore.placeOf(ana)).toEqual(place);
  expect(await one.roomStore.placeOf(ben)).toEqual(place);
  const room = (await one.roomStore.load(code))!;
  expect(room).toMatchObject({ code, version: 2, people: { player: { personId: ana }, rival: { personId: ben } } });
  // Nobody is connected, so it closes in 30 minutes.
  expect(Number(await redisCli("ZSCORE", "work:room", `room:${code}`))).toBe(room.emptySince! + HOUR / 2);
});

it("moves only who enters, and makes the places last as long as the room", async () => {
  const { ana, ben, code, place } = await twoFriends();
  const game = { type: "game", id: await one.games.start(ana, { language: "en" }) } as const;
  await redisCli("PEXPIRE", `place:${ben}`, "60000");

  expect(await one.rooms.watch(ben, code, "server/socket")).toEqual(OK);
  expect(await two.roomStore.placeOf(ana)).toEqual(game);
  expect(await two.roomStore.placeOf(ben)).toEqual(place);
  const [ofRoom, ofBen] = [await redisCli("PTTL", `room:${code}`), await redisCli("PTTL", `place:${ben}`)].map(Number);
  expect(ofBen).toBeGreaterThan(23 * HOUR);
  expect(Math.abs(ofRoom! - ofBen!)).toBeLessThan(5_000);

  expect(await one.rooms.join(ana, code, null)).toEqual(OK);
  expect(await two.roomStore.placeOf(ana)).toEqual(place);
});

it("keeps both changes when two servers change the same room", async () => {
  const { ana, ben, code } = await twoFriends();
  const { version } = (await one.roomStore.load(code))!;

  const replies = await Promise.all([one.rooms.watch(ana, code, "one/a"), two.rooms.watch(ben, code, "two/b")]);

  expect(replies).toEqual([OK, OK]);
  expect(await one.roomStore.load(code)).toMatchObject({
    version: version + 2,
    people: { player: { connection: "one/a" }, rival: { connection: "two/b" } },
  });
});

it("moves the next look at a room only if the room hasn't changed", async () => {
  const { ana, code } = await twoFriends();
  const old = (await one.roomStore.load(code))!;
  expect(await one.rooms.watch(ana, code, "one/a")).toEqual(OK);
  const nextLook = async () => Number(await redisCli("ZSCORE", "work:room", `room:${code}`));
  const planned = await nextLook();

  expect(await two.roomStore.lookLater(old, planned + HOUR)).toBe(false);
  expect(await nextLook()).toBe(planned);
  expect(await two.roomStore.lookLater((await two.roomStore.load(code))!, planned + HOUR)).toBe(true);
  expect(await nextLook()).toBe(planned + HOUR);
});

it("doesn't create a room with a code that is taken, or for a person who has moved", async () => {
  const { ana, code, place } = await twoFriends();
  const room = (await one.roomStore.load(code))!;
  const plan = { deleteAt: Date.now() + HOUR, work: { room: Date.now() + HOUR } };
  const eve = randomUUID();

  expect(await one.roomStore.create({ ...room, version: 1 }, eve, null, plan)).toBe(false);
  expect(await one.roomStore.create({ ...room, code: "222222" }, ana, null, plan)).toBe(false);

  expect(await one.roomStore.load(code)).toEqual(room);
  expect(await one.roomStore.load("222222")).toBeNull();
  expect(await one.roomStore.placeOf(eve)).toBeNull();
  expect(await one.roomStore.placeOf(ana)).toEqual(place);
});

it("deletes a room with its work and the people who are still there, and tells every server once", async () => {
  const { ana, ben, code } = await twoFriends();
  const { ana: other, code: stays } = await twoFriends();
  const game = await one.games.start(ana, { language: "en" });
  const redis = createRedis(REDIS_URL);
  const heard: object[] = [];
  let timesBack = 0;
  redis.announcements(log).listen({
    changed: () => undefined,
    closed: (place) => heard.push(place),
    connected: () => undefined,
    isBack: () => timesBack++,
  });
  redis.connect(log);
  await until(() => expect(timesBack).toBe(2));
  const old = (await one.roomStore.load(code))!;
  await one.rooms.watch(ben, code, "server/socket");

  expect(await two.roomStore.remove(old)).toBe(false);
  expect(await two.roomStore.load(code)).not.toBeNull();
  expect(await two.roomStore.remove((await two.roomStore.load(code))!)).toBe(true);

  await until(() => expect(heard).toEqual([{ type: "room", id: code }]));
  expect(await one.rooms.join(ben, code, null)).toEqual(ROOM_NOT_FOUND);
  expect(await redisCli("EXISTS", `room:${code}`, `place:${ben}`)).toBe("0");
  expect(await redisCli("ZSCORE", "work:room", `room:${code}`)).toBe("");
  expect(await one.roomStore.placeOf(ana)).toEqual({ type: "game", id: game });
  expect(await one.rooms.openRoomOf(other)).toBe(stays);
  await redis.close();
});

it("knows which servers are running, and one that loses its key gets it again when Redis comes back", async () => {
  const cable = await redisCable();
  const redis = createRedis(cable.url);
  redis.connect(log);
  await until(() => redis.works());
  const running = [one.redis.serverId, two.redis.serverId, redis.serverId];
  const key = `server:${redis.serverId}`;

  expect(await one.redis.aliveAmong(["gone", ...running])).toEqual(new Set(running));
  expect(await one.redis.aliveAmong([])).toEqual(new Set());
  expect(Number(await redisCli("PTTL", key))).toBeGreaterThan(30_000);

  cable.cut();
  await redisCli("DEL", key);
  expect(await one.redis.aliveAmong([redis.serverId])).toEqual(new Set());
  await cable.join();

  await until(async () => expect(await one.redis.aliveAmong([redis.serverId])).toEqual(new Set([redis.serverId])));
  await until(() => redis.works());
  await redis.close();
  cable.cut();
});

describe("a guest who signs in", () => {
  const newAccount = () => personOfAccount(randomUUID());
  const free = () => Promise.resolve(true);
  const placeKeys = (...people: string[]) => redisCli("EXISTS", ...people.map((person) => `place:${person}`));

  it("gives their game to the account in one step, with its work and its time", async () => {
    const [guest, account] = [randomUUID(), newAccount()];
    const id = await startedGame(one.games, guest, "player");
    const { version } = (await one.store.load(id))!;
    const end = await redisCli("ZSCORE", "work:game", `end:${id}`);

    await two.games.handOver(guest, account, free);

    expect(await one.store.load(id)).toMatchObject({ personId: account, version: version + 1 });
    expect(await one.store.placeOf(account)).toEqual({ type: "game", id });
    expect(await placeKeys(guest)).toBe("0");
    expect(await redisCli("ZSCORE", "work:game", `end:${id}`)).toBe(end);
    const times = [await redisCli("PTTL", `game:${id}`), await redisCli("PTTL", `place:${account}`)].map(Number);
    expect(times[0]).toBeGreaterThan(24 * HOUR);
    expect(Math.abs(times[0]! - times[1]!)).toBeLessThan(5_000);
  });

  it("gives their place in a room to the account, also while the friend acts, and the friend keeps theirs", async () => {
    const { ana, ben, code, place } = await twoFriends();
    const account = newAccount();
    const old = await one.games.start(account, { language: "en" });
    expect(await one.games.leave(account, old)).toEqual(OK);

    await Promise.all([one.rooms.handOver(ben, account, free), two.rooms.watch(ana, code, "two/a")]);

    expect(await one.roomStore.load(code)).toMatchObject({
      people: { player: { personId: ana, connection: "two/a" }, rival: { personId: account, name: "lynx" } },
    });
    for (const person of [ana, account]) expect(await two.roomStore.placeOf(person)).toEqual(place);
    expect(await placeKeys(ben)).toBe("0");
  });

  it("changes nothing if one of the three things isn't as it was", async () => {
    const [guest, account] = [randomUUID(), newAccount()];
    const id = await startedGame(one.games, guest, "player");
    const game = (await one.store.load(id))!;
    const next = { ...game, personId: account, version: game.version + 1 };
    const plan = { deleteAt: Date.now() + HOUR, work: {} };
    const change = { from: guest, to: account, previous: null };

    expect(await one.store.handOver({ ...next, version: game.version }, plan, change)).toBe(false);
    expect(await one.store.handOver(next, plan, { ...change, previous: { type: "game", id: "other" } })).toBe(false);
    expect(await one.store.handOver(next, plan, { ...change, from: randomUUID() })).toBe(false);

    expect(await two.store.load(id)).toEqual(game);
    expect(await two.store.placeOf(guest)).toEqual({ type: "game", id });
    expect(await placeKeys(account)).toBe("0");
    expect(await one.store.handOver(next, plan, change)).toBe(true);
  });
});

it("puts an entry in the outbox only with a save that works", async () => {
  const ana = randomUUID();
  const id = await startedGame(one.games, ana, "player");
  const game = (await one.store.load(id))!;
  const waiting = () => redisCli("HGET", "outbox", `game:${id}`);
  const work = (name: string) => redisCli("ZSCORE", "work:game", `${name}:${id}`);
  const entry = {
    type: "game",
    id,
    endedAt: 1,
    rival: "simple",
    callMode: false,
    language: "en",
    winner: null,
    reason: "abandoned",
    turns: 1,
  } as const;
  const [deleteAt, endsAt] = [Date.now() + 2 * HOUR, Date.now() + HOUR];

  // Its version isn't the next one.
  expect(await two.store.save(game, { deleteAt, work: { end: endsAt }, entries: [entry] })).toBe(false);
  expect(await waiting()).toBe("");

  const next = { ...game, version: game.version + 1 };
  expect(await two.store.save(next, { deleteAt, work: { end: endsAt }, entries: [entry] })).toBe(true);
  expect(JSON.parse(await waiting())).toEqual(entry);
  expect(Number(await work("end"))).toBe(endsAt);

  // Also without any work, and with some to remove and some to add.
  await redisCli("HDEL", "outbox", `game:${id}`);
  const last = { ...game, version: game.version + 2 };
  expect(await one.store.save(last, { deleteAt, work: {}, entries: [entry] })).toBe(true);
  expect(JSON.parse(await waiting())).toEqual(entry);
  expect(await one.games.leave(ana, id)).toEqual(OK);
  expect(JSON.parse(await waiting())).toMatchObject({ winner: "rival", reason: "surrender", turns: 1 });
  expect(await work("end")).toBe("");
});

it("keeps in the outbox a finished game and its report until each one is removed", async () => {
  const ana = randomUUID();
  const id = await startedGame(one.games, ana, "player");
  await redisCli("DEL", "outbox");
  expect(await two.redis.outbox.some()).toEqual([]);

  const text = "encrypted";
  const report = { type: "report", id: `${id}/m3`, reportedAt: 1, reason: "wrong_answer", language: "en", text } as const;
  const { version, ...game } = (await one.store.load(id))!;
  const plan = { deleteAt: Date.now() + HOUR, work: {}, entries: [report] };
  expect(await one.store.save({ ...game, version: version + 1 }, plan)).toBe(true);
  expect(await two.games.leave(ana, id)).toEqual(OK);

  const entries = await one.redis.outbox.some();
  expect(entries).toHaveLength(2);
  expect(entries).toContainEqual(report);
  const finished = entries.find(({ type }) => type === "game")!;
  expect(finished).toMatchObject({ id, rival: "simple", winner: "rival", reason: "surrender" });
  // They wait as long as it takes.
  expect(await redisCli("PTTL", "outbox")).toBe("-1");

  await one.redis.outbox.remove(finished);
  expect(await two.redis.outbox.some()).toEqual([report]);
  await two.redis.outbox.remove(report);
  expect(await two.redis.outbox.some()).toEqual([]);
});

it("never has the secret of a person", async () => {
  const { person, setCookie } = enterAsGuest(undefined, false);
  const id = await one.games.start(person.id, { language: "en" });
  const secret = /guest=([^;]+)/.exec(setCookie)![1]!;

  const everything = [await redisCli("KEYS", "*"), await redisCli("GET", `game:${id}`)].join("\n");

  expect(everything).toContain(person.id);
  expect(everything).not.toContain(secret);
});
