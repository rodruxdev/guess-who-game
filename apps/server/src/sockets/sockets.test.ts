import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { replySchema, toBrowserSchemas } from "@whox-that/core/protocol";
import { io, type Socket } from "socket.io-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryStore, newGames } from "../games/testing";
import { createGuests } from "../players";
import type { Announcements, Listener } from "./announcements";
import { createSockets } from "./index";

const OK = { ok: true };
const NOT_WATCHING = { ok: false, error: { code: "not_watching" } };
const ELSEWHERE = { reason: "opened_elsewhere" };
const players = createGuests();

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

/** What Redis is for the servers that share it. Its clock moves with each connection. */
function newRedis(tick = 1) {
  let time = 0;
  const hearing = new Set<Listener>();
  const say = (tell: (listener: Listener) => void) => [...hearing].forEach(tell);
  return {
    /** For one server, which can stop hearing the others for a while. */
    link() {
      let own!: Listener;
      const announcements: Announcements = {
        now: () => Promise.resolve((time += tick)),
        connected: (arrival) => Promise.resolve(say(({ connected }) => connected(arrival))),
        listen(listener) {
          own = listener;
          hearing.add(own);
        },
      };
      return {
        announcements,
        lose: () => hearing.delete(own),
        comeBack() {
          hearing.add(own);
          own.isBack();
        },
      };
    },
  };
}

async function newServer({ redis = newRedis(), games = newGames().games } = {}) {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const link = redis.link();
  const logs: object[] = [];
  const log = { error: (details: object) => void logs.push(details) };
  const sockets = createSockets({ server, games, players, announcements: link.announcements, log });
  ends.push(() => server.close(), () => sockets.close());
  return { ...link, logs, address: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

function newPerson() {
  const { person, setCookie } = players.enter(undefined, false);
  return { id: person.id, cookie: setCookie.split(";", 1)[0]! };
}

/** A browser that keeps what arrives, only if it is a message of the protocol. */
async function connect({ address }: { address: string }, { cookie }: { cookie: string }) {
  const socket: Socket = io(address, { transports: ["websocket"], forceNew: true, extraHeaders: { cookie } });
  ends.push(() => socket.disconnect());
  const games: { id: string }[] = [];
  const closed: object[] = [];
  socket.on("game", (message) => void games.push(toBrowserSchemas.game.parse(message)));
  socket.on("closed", (message) => void closed.push(toBrowserSchemas.closed.parse(message)));
  await new Promise<void>((resolve) => socket.once("connect", resolve));
  const send = async (name: string, data: object) => replySchema.parse(await socket.emitWithAck(name, data));
  return { socket, games, closed, send };
}
type Browser = Awaited<ReturnType<typeof connect>>;

async function expectOnly(newest: Browser, ...others: Browser[]) {
  await vi.waitFor(() => expect(others.map(({ closed }) => closed)).toEqual(others.map(() => [ELSEWHERE])));
  await vi.waitFor(() => expect(others.map(({ socket }) => socket.connected)).toEqual(others.map(() => false)));
  // The server answers, so what it had to say before has arrived.
  expect(await newest.send("leave", {})).toEqual(NOT_WATCHING);
  expect(newest.closed).toEqual([]);
}

describe("the connections of one person", () => {
  it("are one, the newest, and other people keep theirs", async () => {
    const server = await newServer();
    const ana = newPerson();
    const bob = await connect(server, newPerson());

    const browsers = [await connect(server, ana), await connect(server, ana), await connect(server, ana)] as const;

    await expectOnly(browsers[2], browsers[0], browsers[1]);
    await expectOnly(bob);
  });

  it("are one again when Redis comes back, also if that happens twice", async () => {
    const server = await newServer();
    const ana = newPerson();
    const first = await connect(server, ana);
    server.lose();
    const second = await connect(server, ana);
    const third = await connect(server, ana);
    expect([first, second, third].flatMap(({ closed }) => closed)).toEqual([]);

    server.comeBack();
    server.comeBack();

    await expectOnly(third, first, second);
  });

  it.each([
    ["older", 0],
    ["newer", 1],
  ])("are one again in two servers when Redis comes back first to the %s one", async (_which, next) => {
    const redis = newRedis();
    const servers = [await newServer({ redis }), await newServer({ redis })] as const;
    const ana = newPerson();
    const first = await connect(servers[0], ana);
    servers.forEach((server) => server.lose());
    const second = await connect(servers[1], ana);

    servers[next]!.comeBack();
    servers[1 - next]!.comeBack();

    await expectOnly(second, first);
  });

  it("don't close each other for arriving at the same moment", async () => {
    const server = await newServer({ redis: newRedis(0) });
    const ana = newPerson();
    const both = [await connect(server, ana), await connect(server, ana)];

    await vi.waitFor(() => expect(both.flatMap(({ closed }) => closed)).toEqual([ELSEWHERE]));
    await expectOnly(both.find(({ closed }) => closed.length === 0)!);
  });
});

describe("when Redis comes back", () => {
  it("tells a person that their game was lost, and they can play another one", async () => {
    const store = new MemoryStore();
    const { games } = newGames({ store });
    const server = await newServer({ games });
    const [ana, bob] = [newPerson(), newPerson()];
    const [lost, kept] = [await games.start(ana.id, { language: "en" }), await games.start(bob.id, { language: "en" })];
    const [browser, other] = [await connect(server, ana), await connect(server, bob)];
    expect(await browser.send("watch", { gameId: lost })).toEqual(OK);
    expect(await other.send("watch", { gameId: kept })).toEqual(OK);
    const { load } = store;
    store.load = (id) => (id === lost ? Promise.resolve(null) : load(id));

    server.lose();
    server.comeBack();
    // Such as both connections with Redis, one after the other.
    server.comeBack();

    await vi.waitFor(() => expect(other.games.map(({ id }) => id)).toEqual([kept, kept, kept]));
    expect(await browser.send("leave", {})).toEqual(NOT_WATCHING);
    expect(browser.closed).toEqual([{ reason: "lost" }]);
    expect(other.closed).toEqual([]);

    const next = await games.start(ana.id, { language: "en" });
    expect(await browser.send("watch", { gameId: next })).toEqual(OK);
    expect(browser.games.map(({ id }) => id)).toEqual([lost, next]);
    expect(server.logs).toEqual([]);
  });
});
