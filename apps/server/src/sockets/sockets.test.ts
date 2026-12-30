import { io } from "socket.io-client";
import { describe, expect, it, vi } from "vitest";
import { aiLike, instantRival, MemoryStore, newGames, settled, startedGame } from "../games/testing";
import { createPlayers, type Visitor } from "../players";
import { personOfAccount } from "../records";
import { type Browser, connect, newPerson, newRedis, newServer, NOT_WATCHING, OK, refused } from "./testing";

const ELSEWHERE = { reason: "opened_elsewhere" };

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

describe("a person with an account", () => {
  const cookie = "session=1";

  it("is recognized once, when they connect", async () => {
    const id = personOfAccount("ana");
    const recognize = vi.fn(
      (): Promise<Visitor> => Promise.resolve({ person: { id, account: { id: "ana", name: "Ana" } }, setCookies: [] }),
    );
    const { games } = newGames();
    const server = await newServer({ games, players: createPlayers({ recognize }) });
    const gameId = await games.start(id, { language: "en" });

    const browser = await connect(server, { cookie });

    expect(await browser.send("watch", { gameId })).toEqual(OK);
    expect(browser.games.map((game) => game.id)).toEqual([gameId]);
    expect(recognize.mock.calls).toEqual([[cookie]]);
  });

  it("can't connect while SQLite fails, not even as the guest of the other cookie", async () => {
    const recognize = () => Promise.reject(new Error("no"));
    const server = await newServer({ players: createPlayers({ recognize }) });
    const extraHeaders = { cookie: `${cookie}; ${newPerson().cookie}` };

    const socket = io(server.address, { transports: ["websocket"], forceNew: true, reconnection: false, extraHeaders });
    await new Promise((resolve) => socket.once("connect_error", resolve));

    expect(socket.connected).toBe(false);
    expect(server.logs).toEqual([{ err: expect.any(Error) as Error }]);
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

describe("a game against the AI", () => {
  it("receives the report of one answer, and the choice of the person when the AI stops", async () => {
    // There is money for one call.
    const { games } = newGames({ ai: aiLike(instantRival()), aiLimits: { newGames: 1, calls: 250_000 } });
    const server = await newServer({ games });
    const ana = newPerson();
    const gameId = await startedGame(games, ana.id, "player", "ai");
    const { send } = await connect(server, ana);
    expect(await send("watch", { gameId })).toEqual(OK);
    expect(await send("act", { action: { type: "ask", text: "Is it female?" } })).toEqual(OK);
    await settled(games, ana.id, gameId);

    // The m3 is the first answer. A whole game can only be reported with a friend.
    expect(await send("report", { messageId: "m3", reason: "wrong_answer" })).toEqual(OK);
    expect(await send("report", { reason: "wrong_answer" })).toEqual(refused("not_available"));
    expect(await send("rivalChoice", { choice: "simple" })).toEqual(refused("not_available"));

    expect(await send("act", { action: { type: "endTurn" } })).toEqual(OK);
    expect(await settled(games, ana.id, gameId)).toMatchObject({ rival: { type: "ai", hasStopped: true } });
    expect(await send("rivalChoice", { choice: "simple" })).toEqual(OK);
    expect(await settled(games, ana.id, gameId)).toMatchObject({ rival: { type: "simple" }, view: { phase: "answering" } });
  });
});
