import { readFile } from "node:fs/promises";
import type { GameMessage } from "@whox-that/core/protocol";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRedis } from "../src/data";
import { expectNoLeak, nextAction } from "../src/games/testing";
import { decrypt } from "../src/records";
import type { Room } from "../src/rooms";
import { Browser, endAll, send, until } from "./browser";
import { DATABASE, REDIS_URL, redisCli, REPORTS_KEY, type Server, sqlite, startedServer, stopped } from "./servers";

const MINUTE = 60_000;

const refused = (code: string) => ({ ok: false, error: { code } });
const rejected = (code: string) => ({ ok: false, error: { code: "rejected", rejection: { code } } });

/** The same Redis as the servers, seen from the test. */
const redis = createRedis(REDIS_URL);
const log = { info: () => undefined, error: () => undefined };
const store = redis.roomStore(log);

let one: Server;
let two: Server;
beforeAll(async () => {
  redis.connect(log);
  [one, two] = await Promise.all([startedServer(), startedServer()]);
  await until(() => redis.ping());
}, 30_000);
afterAll(() => redis.close());
afterAll(endAll);

/** Ana is the admin. */
interface Friends {
  readonly ana: Browser;
  readonly ben: Browser;
  readonly code: string;
}

/** Waits until both have the same version, later than this one. */
const bothSee = (after: number, { ana, ben }: Friends) =>
  until(() => {
    expect(ana.game.version).toBeGreaterThan(after);
    expect(ben.game.version).toBe(ana.game.version);
  });

/** Two people in a new room, each one connected to their own server. They have to choose. */
async function twoFriends(settings: object = {}, servers: readonly [Server, Server] = [one, two]): Promise<Friends> {
  const [ana, ben] = [new Browser("Quiet Ana"), new Browser("Loud Ben")];
  const code = await ana.newRoom(servers[0], settings);
  await ana.open(servers[0], code);
  await ben.join(servers[1], code);
  await ben.open(servers[1], code);
  const friends = { ana, ben, code };
  // Created, watched by Ana, joined and watched by Ben.
  await bothSee(3, friends);
  return friends;
}

/** Ana chooses the first card and Ben the second one, and Ana starts. */
async function start(friends: Friends) {
  const { ana, ben } = friends;
  const { version, characters } = ana.game;
  await ana.act({ type: "choose", character: characters[0]!.id });
  await ben.act({ type: "choose", character: characters[1]!.id });
  await ana.press("start");
  await bothSee(version + 2, friends);
}

async function playing(settings?: object, servers?: readonly [Server, Server]): Promise<Friends> {
  const friends = await twoFriends(settings, servers);
  await start(friends);
  return friends;
}

/** The parts of a game that are the same for both, but for the sides. */
function shared({ id, version, characters, messages, summary, view }: GameMessage) {
  const { phase, firstTurn, turn, turnNumber, toAct, history, result } = view;
  return { id, version, characters, messages, summary, phase, firstTurn, turn, turnNumber, toAct, history, result };
}

/** With "player" and "rival" in the place of each other, as names and as values. */
const turnedAround = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value).replace(/"(player|rival)"/g, (side) => (side === '"player"' ? '"rival"' : '"player"')),
  );

/** Each one is the "player" of the same game. */
function expectSameGame({ ana, ben }: Friends) {
  expect(shared(ben.game)).toEqual(turnedAround(shared(ana.game)));
  for (const [person, friend] of [[ana, ben], [ben, ana]] as const) {
    const { cards, upCount } = person.game.view.own;
    expect(friend.game.view.other).toMatchObject({ upCount, down: cards.map(({ down }) => down) });
    expect(friend.game.rival).toEqual({ type: "person", name: person.nickname });
  }
}

/**
 * Moves all the times of a saved room back, which is the same as waiting. The servers do the rest by
 * themselves: one of them looks at the room in the next second.
 */
async function letTimePass(code: string, ms: number) {
  const room = (await store.load(code))!;
  // The only numbers of 13 digits are times in milliseconds.
  const text = JSON.stringify(room).replace(/\b1\d{12}\b/g, (time) => String(Number(time) - ms));
  const older = { ...(JSON.parse(text) as Room), version: room.version + 1 };
  expect(await store.save(older, { deleteAt: Date.now() + 60 * MINUTE, work: { room: Date.now() } })).toBe(true);
}

/** With time for a second look, 10 seconds later, if another test kills the server that was doing the first one. */
const untilDone = (run: () => void) => until(run, 15_000);

describe.concurrent("a game with a friend, each one in another server", { timeout: 40_000 }, () => {
  it("goes from the first request to the end, and both see the same game", async () => {
    const friends = await twoFriends();
    const { ana, ben, code } = friends;
    const here = { connected: true, hasChosen: false, wantsRematch: false };
    const [ofAna, ofBen] = [{ ...here, name: "Quiet Ana" }, { ...here, name: "Loud Ben" }];
    expect(ana.room).toMatchObject({ code, state: "choosing", player: ofAna, rival: ofBen, admin: "player" });
    expect(ben.room).toMatchObject({ code, state: "choosing", player: ofBen, rival: ofAna, admin: "rival" });

    await start(friends);
    while (ana.game.view.phase !== "ended") {
      expectSameGame(friends);
      const { version } = ana.game;
      const next = [ana, ben].find(({ game }) => game.view.toAct === "player")!;
      await next.act(nextAction(next.game, Math.random));
      await bothSee(version, friends);
    }

    expectSameGame(friends);
    const { messages, summary, view } = ana.game;
    // Without a key of OpenAI, no text has a mark.
    expect(messages).toContainEqual(
      expect.objectContaining({ role: view.firstTurn, text: "Is it female?", status: "sent" }),
    );
    expect(summary?.secrets).toEqual({ player: view.own.secret, rival: ben.game.view.own.secret });
    for (const friend of [ana, ben]) {
      expectNoLeak(friend.games);
      expect(friend.room.state).toBe("ended");
      // They are still in the room, for any server.
      expect((await friend.me(two)).returnTo).toEqual({ roomCode: code });
    }
  });

  it("in call mode has no turns: both guess and move cards at once, and see each wrong guess", async () => {
    const friends = await playing({ callMode: true });
    const { ana, ben } = friends;
    const { version, characters } = ana.game;
    const [ofAna, , wrong] = characters;

    await Promise.all(
      [ana, ben].map(async (person) => {
        await person.act({ type: "guess", character: wrong!.id });
        await person.act({ type: "setCard", position: 0, down: true });
      }),
    );

    await bothSee(version + 3, friends);
    expectSameGame(friends);
    expect(ana.game.view).toMatchObject({ phase: "calling", toAct: null, own: { upCount: 23 }, other: { upCount: 23 } });
    const guesses = ana.game.messages.map((message) => ("params" in message ? message.params : null));
    expect(new Set(guesses)).toEqual(
      new Set(["player", "rival"].map((side) => ({ side, character: wrong!.name, correct: false }))),
    );
    const question = { action: { type: "ask", text: "Is it female?" } };
    expect(await send(ana.socket, "act", question)).toEqual(rejected("wrong_phase"));

    await ben.act({ type: "guess", character: ofAna!.id });
    await bothSee(version + 4, friends);
    expectSameGame(friends);
    expect(ana.game.summary?.result).toEqual({ winner: "rival", reason: "correct_guess" });
  });
});

describe.concurrent("a room refuses", { timeout: 20_000 }, () => {
  it("a start that isn't of the admin, that is too early, or without the friend", async () => {
    const { ana, ben, code } = await twoFriends();
    const { characters } = ana.game;
    const startOf = (person: Browser) => send(person.socket, "start", {});

    expect(await startOf(ana)).toEqual(rejected("not_ready"));
    for (const person of [ana, ben]) await person.act({ type: "choose", character: characters[0]!.id });
    expect(await startOf(ben)).toEqual(refused("not_admin"));
    ben.socket.disconnect();
    await until(() => expect(ana.room.rival?.connected).toBe(false));
    expect(await startOf(ana)).toEqual(refused("not_available"));

    // Nothing was lost meanwhile.
    await ben.open(two, code);
    await ana.press("start");
    await until(() => expect(ben.game.view).toMatchObject({ phase: "asking", own: { secret: characters[0]!.id } }));
  });

  it("another person, whose own game goes on", async () => {
    const friends = await playing();
    const { ana, code } = friends;
    const { version } = ana.game;
    const eve = new Browser("Nosy Eve");
    const gameId = await eve.enter(two);

    expect(await eve.cantJoin(two, code)).toEqual({ status: 409, code: "room_full" });
    // The second one has letters that no code has.
    for (const wrong of ["ZZZZZZ", "O0O0O0"]) {
      expect(await eve.cantJoin(two, wrong)).toEqual({ status: 404, code: "room_not_found" });
    }
    expect(await send(eve.socket, "watch", { roomCode: code })).toEqual(refused("room_not_found"));

    expect((await eve.me(one)).returnTo).toEqual({ gameId });
    // Eve's connection still watches the game.
    await eve.act({ type: "setCard", position: 0, down: true });
    await until(() => expect(eve.game).toMatchObject({ id: gameId, view: { own: { upCount: 23 } } }));
    expect(eve.rooms).toEqual([]);
    // And this is the first change of the room since the start.
    await ana.act({ type: "setCard", position: 0, down: true });
    await bothSee(version, friends);
    expect(ana.game.version).toBe(version + 1);
  });
});

describe.concurrent("a server refuses", { timeout: 20_000 }, () => {
  it("a link in a text or in a nickname, also without OpenAI, and nothing changes", async () => {
    const friends = await playing();
    const { ana, ben } = friends;
    const { version } = ana.game;
    const asker = [ana, ben].find(({ game }) => game.view.toAct === "player")!;
    const question = { action: { type: "ask", text: "Is it in example.com?" }, sendAnyway: true };

    expect(await send(asker.socket, "act", question)).toEqual(refused("link_not_allowed"));
    const eve = new Browser("eve.example.com");
    expect(await eve.cantJoin(two, await new Browser().newRoom(one))).toEqual({ status: 422, code: "offensive_nickname" });

    await asker.act({ type: "ask", text: "Is it very tall?" });
    await bothSee(version, friends);
    expect(ana.game.version).toBe(version + 1);
    for (const { output } of [one, two]) {
      expect(output.logs).toContain("There is no OPENAI_API_KEY");
      expect(output.logs).not.toContain("example.com");
    }
  });

  it("a person who tries many codes, in all the servers together, and Redis doesn't learn their address", async () => {
    const eve = new Browser("Nosy Eve");
    await eve.newGame(one);
    for (let times = 0; times < 10; times++) {
      for (const server of [one, two]) {
        expect(await eve.cantJoin(server, "ZZZZZZ")).toEqual({ status: 404, code: "room_not_found" });
      }
    }

    expect(await eve.cantJoin(one, "ZZZZZZ")).toEqual({ status: 429, code: "too_many_requests" });

    expect((await new Browser().cantJoin(one, "ZZZZZZ")).status).toBe(404);
    const keys = await redisCli("KEYS", "limit:*");
    expect(keys).toContain("limit:join:network:");
    for (const address of [eve.network, "127.0.0.1"]) expect(keys).not.toContain(address);
  });
});

describe.concurrent("a friend who loses the connection", { timeout: 40_000 }, () => {
  it("by loading the page again goes on with the same game", async () => {
    const friends = await playing();
    const { ana, ben, code } = friends;
    const asker = [ana, ben].find(({ game }) => game.view.toAct === "player")!;
    await asker.act({ type: "ask", text: "Is it very tall?" });

    // A browser doesn't wait for the end of the former connection.
    ben.socket.disconnect();
    await ben.open(two, code);

    // The last thing that Ben has came from the new connection.
    await until(() => expectSameGame(friends));
    expect(ben.game.messages).toContainEqual(expect.objectContaining({ text: "Is it very tall?" }));
    expect(ana.room.rival?.connected).toBe(true);
    expect(ana.game.view).toMatchObject({ other: { connected: true }, claimWinAt: null });
  });

  it("by opening the page in another server plays from there, and the first page is closed", async () => {
    const friends = await playing();
    const { ana, ben, code } = friends;
    const first = ben.socket;

    await ben.open(one, code);

    await until(() => expect(first.connected).toBe(false));
    expect(ben.closed).toEqual(["opened_elsewhere"]);
    expect(first.active).toBe(false);
    await ben.act({ type: "setCard", position: 0, down: true });
    await until(() => expect(ana.game.view.other).toMatchObject({ connected: true, upCount: 23 }));
    await until(() => expectSameGame(friends));
  });

  it("because their server stops is away at once, and comes back in another one", async () => {
    const old = await startedServer();
    const friends = await playing({}, [one, old]);
    const { ana, ben, code } = friends;

    expect(await stopped(old)).toEqual({ code: 0, isFast: true });

    // It was saved and announced before the end of the process, so nobody has to notice it.
    await until(() => expect(ana.game.view.other.connected).toBe(false), 3_000);
    expect(ana.room.rival).toMatchObject({ name: "Loud Ben", connected: false });
    expect(ana.game.view.claimWinAt).not.toBeNull();
    expect(ben.closed).toEqual([]);
    ben.socket.disconnect();
    await ben.open(two, code);
    await until(() => expect(ana.game.view).toMatchObject({ other: { connected: true }, claimWinAt: null }));
    await until(() => expectSameGame(friends));
  });

  it("because their server dies is away later, when the key of that server is gone", async () => {
    const dying = await startedServer();
    const { ana, ben, code } = await playing({}, [one, dying]);

    dying.server.kill("SIGKILL");
    await dying.exitCode;
    ben.socket.disconnect();
    // Nobody could tell the room.
    const connection = (await store.load(code))?.people.rival?.connection;
    expect(connection).toEqual(expect.any(String));
    expect(ana.game.view.other.connected).toBe(true);
    // Redis deletes this key by itself, 45 seconds after the last time that the server renewed it.
    await redisCli("DEL", `server:${connection!.split("/")[0]!}`);
    await letTimePass(code, 45_000);

    await untilDone(() => expect(ana.game.view.other.connected).toBe(false));
    expect(ana.game.view.claimWinAt).toBeGreaterThan(ana.game.sentAt);
  });
});

describe.concurrent("time, without any message from a person,", { timeout: 40_000 }, () => {
  it("makes the friend the admin, 2 minutes after the admin goes away", async () => {
    const { ana, ben, code } = await twoFriends();
    ana.socket.disconnect();
    await until(() => expect(ben.room.adminChangeAt).not.toBeNull());
    expect(ben.room.admin).toBe("rival");

    await letTimePass(code, 2 * MINUTE);

    await untilDone(() => expect(ben.room.admin).toBe("player"));
    // Ana comes back as the friend.
    await ana.open(one, code);
    expect(ana.room).toMatchObject({ admin: "rival", adminChangeAt: null });
    const { characters } = ana.game;
    for (const person of [ana, ben]) await person.act({ type: "choose", character: characters[0]!.id });
    expect(await send(ana.socket, "start", {})).toEqual(refused("not_admin"));
    await ben.press("start");
    await until(() => expect(ana.game.view.phase).toBe("asking"));
  });

  it("lets a person claim the win, 2 minutes after their friend goes away", async () => {
    const { ana, ben, code } = await playing();
    const claimWin = () => send(ana.socket, "act", { action: { type: "claimWin" } });
    ben.socket.disconnect();
    await until(() => expect(ana.game.view.other.connected).toBe(false));
    expect(await claimWin()).toEqual(rejected("claim_not_available"));

    await letTimePass(code, 2 * MINUTE);

    expect(await claimWin()).toEqual({ ok: true });
    await until(() => expect(ana.game.summary?.result).toEqual({ winner: "player", reason: "claimed" }));
    await ben.open(two, code);
    expect(ben.game.summary?.result).toEqual({ winner: "rival", reason: "claimed" });
  });

  it("passes the turn of who does nothing in their step", async () => {
    const friends = await playing({ timerMinutes: 1 });
    const { ana, code } = friends;
    const { turn, turnNumber } = ana.game.view;
    expect(ana.game.view.deadline).toBeGreaterThan(ana.game.sentAt);

    await letTimePass(code, MINUTE);

    await untilDone(() => expect(ana.game.view.turnNumber).toBe(turnNumber + 1));
    expect(ana.game.view.turn).not.toBe(turn);
    expect(ana.game.view.deadline).toBeGreaterThan(ana.game.sentAt);
    await until(() => expectSameGame(friends));
  });

  it("closes the room, 30 minutes after the end of the game, and tells both", async () => {
    const { ana, ben, code } = await playing();
    await ben.press("leave");

    await letTimePass(code, 30 * MINUTE);

    for (const friend of [ana, ben]) {
      await untilDone(() => expect(friend.closed).toEqual(["room_closed"]));
      expect((await friend.me(one)).returnTo).toBeNull();
    }
    expect(await send(ana.socket, "rematch", {})).toEqual(refused("not_watching"));
    expect(await new Browser().cantJoin(two, code)).toEqual({ status: 404, code: "room_not_found" });
    // The connection stays, for another game.
    await ana.watch(await ana.newGame(one));
  });
});

describe.concurrent("after a game", { timeout: 40_000 }, () => {
  it("that ended because one gave up, both can ask for a rematch at the same moment", async () => {
    const friends = await playing();
    const { ana, ben } = friends;
    const former = ana.game;
    await ben.press("leave");
    await bothSee(former.version, friends);
    expectSameGame(friends);
    expect(ana.game.summary?.result).toEqual({ winner: "player", reason: "surrender" });
    expect(ana.room).toMatchObject({ state: "ended", rival: { connected: true } });
    const { version } = ana.game;

    await Promise.all([ana.press("rematch"), ben.press("rematch")]);

    // One change for each one.
    await bothSee(version + 1, friends);
    const again = { hasChosen: false, wantsRematch: false };
    expect(ana.room).toMatchObject({ version: version + 2, state: "choosing", player: again, rival: again, admin: "player" });
    expect(ana.game).toMatchObject({ messages: [], summary: null, view: { history: [] } });
    expect(ana.game.id).not.toBe(former.id);
    expect(ana.game.view.firstTurn).not.toBe(former.view.firstTurn);
    expectSameGame(friends);
    await start(friends);
  });

  it("that was reported nobody wins, and who joins next receives nothing of it", async () => {
    const friends = await playing();
    const { ana, ben, code } = friends;
    const asker = [ana, ben].find(({ game }) => game.view.toAct === "player")!;
    await asker.act({ type: "ask", text: "Our little secret?" });
    await ben.press("report");
    const reported = { winner: null, reason: "reported" };
    await until(() => expect(ana.game.summary?.result).toEqual({ ...reported, reportedBy: "rival" }));
    await until(() => expectSameGame(friends));
    expect(ben.game.summary?.result).toEqual({ ...reported, reportedBy: "player" });
    const former = ana.game.id;
    await ben.press("leave");
    const { length } = ben.rooms;

    const eve = new Browser("New Eve");
    await eve.join(two, code);
    await eve.open(two, code);

    const next = { ana, ben: eve, code };
    await until(() => expectSameGame(next));
    expect(ana.room).toMatchObject({ state: "choosing", rival: { name: "New Eve", connected: true }, admin: "player" });
    await start(next);
    const received = JSON.stringify([eve.rooms, eve.games]);
    for (const hidden of [former, "Our little secret?", "Loud Ben"]) expect(received).not.toContain(hidden);
    // And Ben receives nothing of the new one.
    expect(ben.rooms).toHaveLength(length);
    expect((await ben.me(two)).returnTo).toBeNull();
  });

  it("that was reported, only the key of the server can read what the other person wrote", async () => {
    const { ana, ben } = await playing();
    const [writer, reporter] = ana.game.view.toAct === "player" ? [ana, ben] : [ben, ana];
    await writer.act({ type: "ask", text: "Are you an awful person?" });

    expect(await send(reporter.socket, "report", { reason: "offensive" })).toEqual({ ok: true });

    // In what is saved, who created the room is the "player".
    const id = `${ana.game.id}/${reporter === ana ? "player" : "rival"}`;
    const report = await until(() => {
      const [row] = sqlite("SELECT * FROM reports WHERE id = ?", id);
      expect(row).toMatchObject({ reason: "offensive", language: "en" });
      return row!;
    });
    const content: unknown = JSON.parse(decrypt(Buffer.from(REPORTS_KEY, "base64"), id, String(report.text)));
    expect(content).toEqual({ name: writer.nickname, messages: ["Are you an awful person?"] });
    await until(async () => expect(await redisCli("HEXISTS", "outbox", `report:${id}`)).toBe("0"));
    // What SQLite wrote last is still in the second file. The last test looks at the logs.
    const saved = await Promise.all([DATABASE, `${DATABASE}-wal`].map((file) => readFile(file, "latin1")));
    for (const place of [...saved, await redisCli("HGETALL", "outbox")]) {
      for (const hidden of ["awful", "Quiet Ana", "Loud Ben"]) expect(place).not.toContain(hidden);
    }
    // It is really there.
    expect(saved.join("")).toContain(report.text);
  });

  it("that a person leaves for another one, the friend wins and sees that they are gone", async () => {
    const { ana, ben } = await playing();

    const gameId = await ben.newGame(one);

    expect((await ben.me(two)).returnTo).toEqual({ gameId });
    await until(() => expect(ana.game.summary?.result).toEqual({ winner: "player", reason: "surrender" }));
    await until(() => expect(ana.room).toMatchObject({ state: "ended", rival: null }));
    expect(ben.closed).toEqual([]);
  });
});
