import { errorBodySchema, gamePlaceSchema, meSchema, roomPlaceSchema } from "@whox-that/core/protocol";
import { CAST } from "@whox-that/core/rival/testing";
import type { InjectOptions } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Place } from "../games";
import { aiLike, instantRival, MemoryBudget, MemoryStore, newGames, seen } from "../games/testing";
import { createPlayers, guestIn, type Person } from "../players";
import { personOfAccount, type Totals } from "../records";
import { MemoryRoomStore, newRooms } from "../rooms/testing";
import { addGames, createApp, createPlaces } from "./index";
import { newLimits } from "./testing";

const apps: ReturnType<typeof createApp>[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

interface Options {
  readonly proxies?: number;
  readonly mayBeOffensive?: (text: string) => Promise<boolean>;
  /** What the AI has already spent today. Without it, there is no AI. */
  readonly spent?: number;
  /** Who has the cookie "session". Without one, everyone is a guest. */
  readonly account?: Person["account"];
  readonly totals?: Totals;
  /** If Redis is almost full. */
  readonly isFull?: () => boolean;
}

/** The account wins over any other cookie. */
const accountsWith = (account: Person["account"]) => ({
  recognize: (cookies = "") =>
    Promise.resolve(
      account && cookies.includes("session=")
        ? { person: { id: personOfAccount(account.id), account }, setCookies: ["session=1; HttpOnly", "cache=1; HttpOnly"] }
        : { person: null, setCookies: [] },
    ),
});

const AI_LIMITS = { newGames: 1_000_000, calls: 2_000_000 };

function start({
  proxies,
  mayBeOffensive = () => Promise.resolve(false),
  spent,
  account = null,
  totals,
  isFull = () => false,
}: Options = {}) {
  const lines: string[] = [];
  const places = new Map<string, Place>();
  const store = new MemoryStore(places);
  const ai = spent === undefined ? null : aiLike(instantRival());
  const budget = new MemoryBudget(spent);
  const { counts, limits } = newLimits();
  const giveBack = (countedIn: readonly string[]) => limits.giveBack(countedIn);
  const { games } = newGames({ store, ai, budget, aiLimits: AI_LIMITS, giveBack });
  const { rooms } = newRooms({ store: new MemoryRoomStore(places), mayBeOffensive });
  const app = createApp({ logLevel: "trace", logTo: { write: (line) => void lines.push(line) }, proxies, parts: {} });
  addGames(app, {
    games,
    rooms,
    places: createPlaces({ games, rooms }),
    players: createPlayers(accountsWith(account)),
    signIn: ["github"],
    totalsOf: () => (totals ? Promise.resolve(totals) : Promise.reject(new Error("SECRET"))),
    limits,
    isFull: () => Promise.resolve(isFull()),
    networksKey: Buffer.alloc(32, "k"),
    now: Date.now,
  });
  apps.push(app);
  const postTo = (url: string) => (payload: InjectOptions["payload"], headers: Record<string, string> = {}) =>
    app.inject({ method: "POST", url, payload, headers: { host: "game.test", ...headers } });
  const me = async (headers = {}) => meSchema.parse((await app.inject({ url: "/api/me", headers })).json());
  return {
    app,
    games,
    rooms,
    store,
    budget,
    lines,
    counts,
    /** The counters of the AI games. */
    aiCounts: () => [...counts].filter(([name]) => name.startsWith("ai:")),
    limits,
    me,
    post: postTo("/api/games"),
    create: postTo("/api/rooms"),
    join: (code: string, headers?: Record<string, string>, payload: InjectOptions["payload"] = {}) =>
      postTo(`/api/rooms/${encodeURIComponent(code)}/join`)(payload, headers),
    idOf: (cookie: string) => guestIn(cookie)!.id,
    returnTo: async (cookie: string) => (await me({ cookie })).returnTo,
  };
}

const NEW = { opponent: "simple", language: "en" };
const NEW_AI = { ...NEW, opponent: "ai" };
const NEW_ROOM = { language: "en", timerMinutes: null, callMode: false };
const cookieOf = (response: { headers: Record<string, unknown> }) =>
  String(response.headers["set-cookie"]).split(";", 1)[0]!;
const codeOf = (response: { json: () => unknown }) => roomPlaceSchema.parse(response.json()).roomCode;

/** The answer is an error of the protocol, and doesn't repeat what was sent. */
function expectError(response: { statusCode: number; body: string }, status: number, code: string) {
  expect(errorBodySchema.parse(JSON.parse(response.body))).toEqual({ error: { code } });
  expect(response.statusCode).toBe(status);
  expect(response.body).not.toContain("SECRET");
}

describe("GET /api/me", () => {
  it("knows a new person as a guest, and doesn't need to remember them", async () => {
    const { app, counts } = start({ spent: 0 });

    const response = await app.inject("/api/me");

    expect(meSchema.parse(response.json())).toEqual({
      type: "guest",
      name: null,
      aiGamesLeft: 1,
      returnTo: null,
      signIn: ["github"],
      totals: null,
    });
    expect(response.headers).not.toHaveProperty("set-cookie");
    expect([...counts]).toEqual([]);
  });

  it("has the unfinished game to go back to, only for its person", async () => {
    const { games, idOf, me, post } = start();
    const created = await post(NEW);
    const cookie = cookieOf(created);

    expect((await me({ cookie })).returnTo).toEqual(created.json());
    expect((await me()).returnTo).toBeNull();

    await games.leave(idOf(cookie), gamePlaceSchema.parse(created.json()).gameId);
    expect((await me({ cookie })).returnTo).toBeNull();
  });
});

describe("POST /api/games", () => {
  it("starts a game and keeps the person in a cookie, which nothing else has", async () => {
    const { games, idOf, lines, post } = start();

    const response = await post(NEW, { "x-forwarded-proto": "https" });

    expect(response.statusCode).toBe(200);
    const { gameId } = gamePlaceSchema.parse(response.json());
    expect(await seen(games, idOf(cookieOf(response)), gameId)).toMatchObject({ language: "en", view: { phase: "choosing" } });
    expect(response.headers["set-cookie"]).toContain("Secure");
    const secret = cookieOf(response).split("=")[1]!;
    expect(response.body + lines.join("")).not.toContain(secret);
  });

  it("keeps the same person in the next game, where the first turn alternates", async () => {
    const { games, idOf, post } = start();
    const first = await post(NEW);
    const cookie = cookieOf(first);
    const { gameId: previousGameId } = gamePlaceSchema.parse(first.json());

    const second = await post({ ...NEW, previousGameId }, { cookie });

    expect(cookieOf(second)).toBe(cookie);
    const firstTurns = await Promise.all(
      [first, second].map(async (response) => (await seen(games, idOf(cookie), gamePlaceSchema.parse(response.json()).gameId)).view.firstTurn),
    );
    expect(new Set(firstTurns).size).toBe(2);
  });

  it("starts a game against the AI while the budget of the day has room", async () => {
    const { games, post, idOf } = start({ spent: AI_LIMITS.newGames - 1 });

    const response = await post(NEW_AI);

    expect(response.statusCode).toBe(200);
    const { gameId } = gamePlaceSchema.parse(response.json());
    expect(await seen(games, idOf(cookieOf(response)), gameId)).toMatchObject({ rival: { type: "ai", hasStopped: false } });
  });

  it.each([
    ["the server has no AI", undefined, 409, "not_available"],
    ["the budget of the day is spent", AI_LIMITS.newGames, 503, "ai_budget_spent"],
  ])("starts nothing against the AI when %s, and the person stays where they were", async (_why, spent, status, code) => {
    const { post, aiCounts, me } = start({ spent });
    const former = await post(NEW);
    const cookie = cookieOf(former);

    expectError(await post(NEW_AI, { cookie }), status, code);

    expect(await me({ cookie })).toMatchObject({ aiGamesLeft: 0, returnTo: former.json<object>() });
    expect(aiCounts()).toEqual([]);
    expect((await post(NEW, { cookie })).statusCode).toBe(200);
  });

  it.each<[string, InjectOptions["payload"], Record<string, string>]>([
    ["broken JSON", '{"SECRET', { "content-type": "application/json" }],
    ["nothing", undefined, {}],
    ["an unknown field", { ...NEW, SECRET: "SECRET" }, {}],
    ["a wrong value", { ...NEW, language: "SECRET" }, {}],
    ["another type of content", "SECRET", { "content-type": "application/xml" }],
    ["too much", { ...NEW, previousGameId: "SECRET".repeat(4_000) }, {}],
    ["another origin", NEW, { origin: "https://SECRET.test" }],
    ["an origin that isn't an address", NEW, { origin: "null" }],
    ["the same name in another port", NEW, { origin: "http://game.test:8080" }],
  ])("refuses %s", async (_what, payload, headers) => {
    const { post } = start();

    const response = await post(payload, headers);

    expectError(response, 400, "invalid_request");
    expect(response.headers).not.toHaveProperty("set-cookie");
  });

  it("accepts the page of its own host", async () => {
    const { post } = start();

    expect((await post(NEW, { origin: "https://game.test" })).statusCode).toBe(200);
  });
});

describe("POST /api/rooms", () => {
  it("creates a room, which is where the person goes back to", async () => {
    const { rooms, create, idOf, returnTo } = start();

    const response = await create({ ...NEW_ROOM, timerMinutes: 2, nickname: " Ana " });

    expect(response.statusCode).toBe(200);
    const [code, cookie] = [codeOf(response), cookieOf(response)];
    const { room } = (await rooms.messagesFor(idOf(cookie), code))!;
    expect(room).toMatchObject({ player: { name: "Ana" }, settings: { language: "en", timerMinutes: 2, callMode: false } });
    expect(await returnTo(cookie)).toEqual({ roomCode: code });
  });

  it.each<[string, InjectOptions["payload"]]>([
    ["nothing", undefined],
    ["an unknown field", { ...NEW_ROOM, SECRET: "SECRET" }],
    ["a call with a timer", { ...NEW_ROOM, callMode: true, timerMinutes: 1 }],
    ["a long nickname", { ...NEW_ROOM, nickname: "SECRET".repeat(4) }],
  ])("refuses %s", async (_what, payload) => {
    const { create } = start();

    const response = await create(payload);

    expectError(response, 400, "invalid_request");
    expect(response.headers).not.toHaveProperty("set-cookie");
  });
});

describe("POST /api/rooms/:code/join", () => {
  it("lets a friend in with the code as they type it, and the logs never have it", async () => {
    const { rooms, lines, create, join, idOf, returnTo } = start();
    const code = codeOf(await create(NEW_ROOM));

    const response = await join(` ${code.toLowerCase()} `, {}, { nickname: "Ben" });

    expect(codeOf(response)).toBe(code);
    const cookie = cookieOf(response);
    expect((await rooms.messagesFor(idOf(cookie), code))?.room).toMatchObject({ state: "choosing", player: { name: "Ben" } });
    expect(await returnTo(cookie)).toEqual({ roomCode: code });
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.join("").toUpperCase()).not.toContain(code);
  });

  it.each(["ZZZZZZ", "SECRET1", "O0O0O0", "%", " "])("finds no room with the code %j", async (code) => {
    const { join } = start();

    const response = await join(code);

    expectError(response, 404, "room_not_found");
    expect(response.headers).not.toHaveProperty("set-cookie");
  });

  it("refuses a third person, and a wrong body", async () => {
    const { create, join } = start();
    const code = codeOf(await create(NEW_ROOM));
    await join(code);

    const third = await join(code);

    expectError(third, 409, "room_full");
    expect(third.headers).not.toHaveProperty("set-cookie");
    expectError(await join(code, {}, { nickname: "SECRET\nSECRET" }), 400, "invalid_request");
  });
});

/** A room where two people, given by their cookies, are playing. */
async function playing({ rooms, create, join, idOf }: ReturnType<typeof start>) {
  const created = await create(NEW_ROOM);
  const code = codeOf(created);
  const cookies = [cookieOf(created), cookieOf(await join(code))] as const;
  for (const id of cookies.map(idOf)) {
    await rooms.watch(id, code, `one/${id}`);
    await rooms.act(id, code, { type: "choose", character: CAST[0]!.id });
  }
  expect(await rooms.start(idOf(cookies[0]), code)).toEqual({ ok: true });
  return { code, cookies };
}

describe("a person who enters another place", () => {
  type App = ReturnType<typeof start>;
  const ways: [string, (app: App, cookie: string) => ReturnType<App["post"]>][] = [
    ["a new game", ({ post }, cookie) => post(NEW, { cookie })],
    ["a new room", ({ create }, cookie) => create(NEW_ROOM, { cookie })],
    ["another room", async ({ create, join }, cookie) => join(codeOf(await create(NEW_ROOM)), { cookie })],
  ];

  it.each(ways)("gives up and leaves the room where they were playing, for %s", async (_what, enter) => {
    const app = start();
    const { code, cookies } = await playing(app);
    const [ana, ben] = cookies;

    const response = await enter(app, ana);

    expect(response.statusCode).toBe(200);
    expect(await app.returnTo(ana)).toEqual(response.json());
    expect(await app.rooms.messagesFor(app.idOf(ana), code)).toBeNull();
    const { room, game } = (await app.rooms.messagesFor(app.idOf(ben), code))!;
    expect(room).toMatchObject({ state: "ended", rival: null, admin: "player" });
    expect(game?.summary?.result).toEqual({ winner: "player", reason: "surrender" });
  });

  it.each(ways)("ends their game against the rival as a draw, for %s", async (_what, enter) => {
    const app = start();
    const first = await app.post(NEW);
    const cookie = cookieOf(first);

    const response = await enter(app, cookie);

    expect(await app.returnTo(cookie)).toEqual(response.json());
    const { gameId } = gamePlaceSchema.parse(first.json());
    expect((await seen(app.games, app.idOf(cookie), gameId)).summary?.result).toEqual({ winner: null, reason: "abandoned" });
  });

  it("stays in the former one if the room is full or doesn't exist", async () => {
    const app = start();
    const { code: full } = await playing(app);
    const { code, cookies } = await playing(app);
    const game = await app.post(NEW);

    for (const wrong of [full, "ZZZZZZ"]) {
      for (const cookie of [cookies[0], cookieOf(game)]) expect((await app.join(wrong, { cookie })).statusCode).not.toBe(200);
    }

    expect(await app.returnTo(cookies[0])).toEqual({ roomCode: code });
    expect((await app.rooms.messagesFor(app.idOf(cookies[0]), code))?.room.state).toBe("playing");
    expect(await app.returnTo(cookieOf(game))).toEqual(game.json());
  });

  it("gets the new one although leaving the former one fails", async () => {
    const { rooms, lines, create, post, returnTo } = start();
    const cookie = cookieOf(await create(NEW_ROOM));
    vi.spyOn(rooms, "leave").mockRejectedValue(new Error("SECRET"));

    const response = await post(NEW, { cookie });

    expect(response.statusCode).toBe(200);
    expect(await returnTo(cookie)).toEqual(gamePlaceSchema.parse(response.json()));
    expect(lines.join("")).toContain("The server failed");
    expect(lines.join("")).not.toContain("SECRET");
  });

  it("goes on in the same room by joining it again", async () => {
    const app = start();
    const { code, cookies } = await playing(app);
    const seenByBen = async () => (await app.rooms.messagesFor(app.idOf(cookies[1]), code))!.room;
    const { version } = await seenByBen();

    expect(codeOf(await app.join(code, { cookie: cookies[0] }))).toBe(code);

    expect(await seenByBen()).toMatchObject({ version, state: "playing" });
  });

  it("is only in the room that they join, also if two requests had left them in both", async () => {
    const { rooms, create, join, idOf, returnTo } = start();
    const created = await create(NEW_ROOM);
    const [code, cookie] = [codeOf(created), cookieOf(created)];
    const other = await rooms.create(idOf(cookie), { language: "en", timerMinutes: null, callMode: false, nickname: null });
    expect(await returnTo(cookie)).toEqual({ roomCode: other });

    await join(code, { cookie });

    expect(await returnTo(cookie)).toEqual({ roomCode: code });
    expect(await rooms.messagesFor(idOf(cookie), other)).toBeNull();
  });
});

describe("a nickname that may be offensive or has a link", () => {
  it.each(["SECRET", "Ben.gg"])("such as %s is refused before the person enters", async (nickname) => {
    const mayBeOffensive = (text: string) => Promise.resolve(text.includes("SECRET"));
    const { rooms, lines, create, join, post, returnTo } = start({ mayBeOffensive });
    const code = codeOf(await create({ ...NEW_ROOM, nickname: "Ana" }));
    const game = await post(NEW);
    const cookie = cookieOf(game);
    const saving = vi.spyOn(rooms, "create");

    for (const response of [await create({ ...NEW_ROOM, nickname }, { cookie }), await join(code, { cookie }, { nickname })]) {
      expectError(response, 422, "offensive_nickname");
      expect(response.headers).not.toHaveProperty("set-cookie");
    }

    expect(saving).not.toHaveBeenCalled();
    expect(await returnTo(cookie)).toEqual(game.json());
    expect(lines.join("")).not.toContain(nickname);
    // Nobody took the place.
    expect((await join(code, { cookie }, { nickname: "Ben" })).statusCode).toBe(200);
  });
});

describe("a person with an account", () => {
  const ANA = { id: "ana", name: "Ana" };
  const cookie = "session=1";
  const NONE = { wins: 0, losses: 0, draws: 0 };
  const totals = { simple: { wins: 2, losses: 1, draws: 0 }, ai: NONE, friend: NONE };

  it("is known with their totals, and gets the cookies of their session again", async () => {
    const { app } = start({ spent: 0, account: ANA, totals });

    const response = await app.inject({ url: "/api/me", headers: { cookie } });

    expect(meSchema.parse(response.json())).toEqual({
      type: "account",
      name: "Ana",
      aiGamesLeft: 3,
      returnTo: null,
      signIn: ["github"],
      totals,
    });
    expect(response.headers["set-cookie"]).toEqual(["session=1; HttpOnly", "cache=1; HttpOnly"]);
  });

  it("can go back to their game while SQLite fails", async () => {
    const { app, lines, post } = start({ account: ANA });
    const created = await post(NEW, { cookie });
    // They don't need the cookie of a guest.
    expect(created.headers["set-cookie"]).toEqual(["session=1; HttpOnly", "cache=1; HttpOnly"]);

    const response = await app.inject({ url: "/api/me", headers: { cookie } });

    expect(meSchema.parse(response.json())).toMatchObject({ type: "account", totals: null, returnTo: created.json<object>() });
    expect(lines.join("")).toContain("The server failed");
    expect(lines.join("")).not.toContain("SECRET");
  });

  it.each([
    ["their nickname", "Anita", ANA, "Anita"],
    ["the name of the account without one", undefined, ANA, "Ana"],
    ["no name if the one of the account may be offensive", undefined, { ...ANA, name: "Rude" }, null],
    ["no name if the one of the account has a link", undefined, { ...ANA, name: "ana.gg" }, null],
    ["no name if there is none", undefined, { ...ANA, name: null }, null],
  ])("shows a friend %s", async (_what, nickname, account, expected) => {
    const mayBeOffensive = (text: string) => Promise.resolve(text === "Rude");
    const { rooms, create, join, idOf } = start({ account, mayBeOffensive });
    const guest = await create(NEW_ROOM);
    const code = codeOf(guest);

    expect((await join(code, { cookie }, { nickname })).statusCode).toBe(200);
    expect((await rooms.messagesFor(idOf(cookieOf(guest)), code))?.room.rival?.name).toBe(expected);

    const own = codeOf(await create({ ...NEW_ROOM, nickname }, { cookie }));
    expect((await rooms.messagesFor(personOfAccount(account.id), own))?.room.player.name).toBe(expected);
  });
});

describe("the AI games of a person", () => {
  const ACCOUNT = { id: "ana", name: "Ana" };
  const cookie = "session=1";
  const ofDay = (day: string) => `ai:day:${day}:${personOfAccount(ACCOUNT.id)}`;
  /** The one of their network. */
  const NETWORK = expect.stringMatching(/^ai:accounts:2001-01-01:/) as string;

  it("are one for a guest, who stays in it, and 3 more when they sign in", async () => {
    const { me, post } = start({ spent: 0, account: ACCOUNT });
    const game = await post(NEW_AI);
    const guest = cookieOf(game);

    expectError(await post(NEW_AI, { cookie: guest }), 429, "no_ai_games_left");

    expect(await me({ cookie: guest })).toMatchObject({ aiGamesLeft: 0, returnTo: game.json<object>() });
    expect((await post(NEW, { cookie: guest })).statusCode).toBe(200);
    expect((await me({ cookie: `${guest}; ${cookie}` })).aiGamesLeft).toBe(3);
  });

  it("let only one of two requests at the same moment have the last one", async () => {
    const { me, post, aiCounts } = start({ spent: 0, account: ACCOUNT });
    for (const left of [2, 1]) {
      expect((await post(NEW_AI, { cookie })).statusCode).toBe(200);
      expect((await me({ cookie })).aiGamesLeft).toBe(left);
    }

    const both = await Promise.all([post(NEW_AI, { cookie }), post(NEW_AI, { cookie })]);

    expect(both.map(({ statusCode }) => statusCode).toSorted()).toEqual([200, 429]);
    expect(await me({ cookie })).toMatchObject({
      aiGamesLeft: 0,
      returnTo: both.find(({ statusCode }) => statusCode === 200)!.json<object>(),
    });
    expect(aiCounts().map(([, count]) => count)).toEqual([3, 3]);
  });

  it("don't include one where the AI stops, also if it is already the next day", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2001, 0, 1, 23, 59) });
    const { games, budget, me, post, aiCounts } = start({ spent: 0, account: ACCOUNT });
    const { gameId } = gamePlaceSchema.parse((await post(NEW_AI, { cookie })).json());
    expect(aiCounts()).toEqual([[ofDay("2001-01-01"), 1], [NETWORK, 1]]);
    vi.setSystemTime(Date.UTC(2001, 0, 2));
    // From now on, no game can call the AI.
    budget.total = AI_LIMITS.calls;

    const personId = personOfAccount(ACCOUNT.id);
    await games.act(personId, gameId, { type: "choose", character: CAST[0]!.id });
    // If it is their turn. If not, the AI has already stopped in its own.
    await games.act(personId, gameId, { type: "ask", text: "Is it female?" });

    // After its three tries, which take 4 seconds.
    await vi.waitFor(() => expect(aiCounts()).toEqual([[ofDay("2001-01-01"), 0], [NETWORK, 0]]), { timeout: 8_000 });
    expect((await seen(games, personId, gameId)).rival).toEqual({ type: "ai", hasStopped: true, isResting: true });
    budget.total = 0;
    expect((await me({ cookie })).aiGamesLeft).toBe(3);
  }, 10_000);

  it("don't include one that couldn't start", async () => {
    const { store, post, aiCounts } = start({ spent: 0 });
    const { create } = store;
    store.create = () => Promise.reject(new Error("SECRET"));

    const response = await post(NEW_AI);

    expectError(response, 500, "server_error");
    expect(aiCounts().map(([, count]) => count)).toEqual([0, 0]);
    store.create = create;
    expect((await post(NEW_AI)).statusCode).toBe(200);
  });

  it("are 0 when nobody can count them, and the person still knows where they were", async () => {
    const { limits, lines, idOf, me, post } = start({ spent: 0 });
    const game = await post(NEW);
    const guest = cookieOf(game);
    vi.spyOn(limits, "used").mockRejectedValue(new Error("SECRET"));

    expect(await me({ cookie: guest })).toMatchObject({ aiGamesLeft: 0, returnTo: game.json<object>() });

    expect(lines.join("")).toContain("The server failed");
    for (const secret of ["SECRET", idOf(guest)]) expect(lines.join("")).not.toContain(secret);
  });
});

describe("too many requests", () => {
  /** Behind a proxy, which writes the address. */
  const from = (address: string, cookie?: string) => ({ "x-forwarded-for": address, ...(cookie && { cookie }) });
  const repeat = async (times: number, run: (index: number) => Promise<{ statusCode: number }>) => {
    const statuses = [];
    for (let index = 0; index < times; index++) statuses.push((await run(index)).statusCode);
    return new Set(statuses);
  };

  it("are more than 30 new games and rooms of a person, who stays where they were", async () => {
    const { post, create, returnTo } = start({ proxies: 1 });
    // Before this one, nobody knows them.
    const cookie = cookieOf(await post(NEW, from("203.0.113.1")));
    const enter = (index: number) =>
      index % 2 === 0 ? create(NEW_ROOM, from("203.0.113.1", cookie)) : post(NEW, from("203.0.113.2", cookie));
    expect(await repeat(30, enter)).toEqual(new Set([200]));
    const place = await returnTo(cookie);

    for (const index of [0, 1]) expectError(await enter(index), 429, "too_many_requests");

    expect(await returnTo(cookie)).toEqual(place);
    expect((await post(NEW, from("203.0.113.1"))).statusCode).toBe(200);
  });

  it("are more than 120 in a network, also for people without a cookie", async () => {
    const { post } = start({ proxies: 1 });
    expect(await repeat(120, (index) => post(NEW, from(`2001:db8:1:2::${index}`)))).toEqual(new Set([200]));

    const response = await post(NEW, from("2001:db8:1:2:9::1"));

    expectError(response, 429, "too_many_requests");
    expect(response.headers).not.toHaveProperty("set-cookie");
    expect((await post(NEW, from("2001:db8:1:3::1"))).statusCode).toBe(200);
  });

  it("are more than 20 joins of a person, or 60 in a network, also with the right code", async () => {
    const { create, join, post } = start({ proxies: 1 });
    const code = codeOf(await create(NEW_ROOM, from("203.0.113.1")));
    const cookie = cookieOf(await post(NEW, from("203.0.113.1")));
    expect(await repeat(20, () => join("ZZZZZZ", from("203.0.113.1", cookie)))).toEqual(new Set([404]));

    expectError(await join(code, from("203.0.113.1", cookie)), 429, "too_many_requests");
    expect((await post(NEW, from("203.0.113.1", cookie))).statusCode).toBe(200);

    expect(await repeat(40, () => join("ZZZZZZ", from("203.0.113.1")))).toEqual(new Set([404]));
    expectError(await join(code, from("203.0.113.1")), 429, "too_many_requests");
    expect((await join(code, from("203.0.113.2"))).statusCode).toBe(200);
  });

  it.each([
    [0, (index: number) => `203.0.113.${index}`],
    [1, (index: number) => `203.0.113.${index}, 198.51.100.7`],
    [2, (index: number) => `203.0.113.${index}, 198.51.100.7, 192.0.2.1`],
  ])("with %i proxies can't be avoided by writing another address in the header", async (proxies, headerOf) => {
    const { post, counts, lines } = start({ proxies });

    await repeat(3, (index) => post(NEW, from(headerOf(index))));

    expect([...counts.values()]).toEqual([3]);
    const kept = [...counts.keys(), ...lines].join("");
    for (const address of ["203.0.113", "198.51.100.7", "127.0.0.1"]) expect(kept).not.toContain(address);
  });

  it("don't include the wrong ones", async () => {
    const { post, create, join, counts } = start();

    expect(await repeat(1, () => post({}))).toEqual(new Set([400]));
    expect(await repeat(1, () => create({}))).toEqual(new Set([400]));
    expect(await repeat(1, () => join("O0O0O0"))).toEqual(new Set([404]));

    expect([...counts]).toEqual([]);
  });
});

describe("while Redis is almost full", () => {
  it("nobody starts a game or a room, before anything is counted, and the person stays where they were", async () => {
    let full = false;
    const { store, aiCounts, counts, create, post, me } = start({ spent: 0, isFull: () => full });
    const former = await post(NEW);
    const cookie = cookieOf(former);
    const before = [...counts];
    const creating = vi.spyOn(store, "create");
    full = true;

    for (const response of [await post(NEW, { cookie }), await post(NEW_AI), await create(NEW_ROOM, { cookie })]) {
      expectError(response, 503, "server_full");
      expect(response.headers).not.toHaveProperty("set-cookie");
    }

    expect(creating).not.toHaveBeenCalled();
    expect([...counts]).toEqual(before);
    expect(aiCounts()).toEqual([]);
    expect(await me({ cookie })).toMatchObject({ aiGamesLeft: 1, returnTo: former.json<object>() });
    full = false;
    expect((await post(NEW, { cookie })).statusCode).toBe(200);
  });

  it("the open games and rooms go on: a move, a friend who joins, an end and a rematch", async () => {
    let full = false;
    const app = start({ isFull: () => full });
    const { games, rooms, idOf, post, create, join, returnTo } = app;
    const game = await post(NEW);
    const ana = idOf(cookieOf(game));
    const { gameId } = gamePlaceSchema.parse(game.json());
    const waiting = codeOf(await create(NEW_ROOM));
    const { code, cookies } = await playing(app);
    full = true;

    expect(await games.act(ana, gameId, { type: "choose", character: CAST[0]!.id })).toEqual({ ok: true });
    expect(await games.leave(ana, gameId)).toEqual({ ok: true });
    const friend = await join(waiting);
    expect(await returnTo(cookieOf(friend))).toEqual({ roomCode: waiting });
    const [first, second] = cookies.map(idOf);
    expect(await rooms.leave(first!, code)).toEqual({ ok: true });
    for (const person of [first!, second!]) expect(await rooms.rematch(person, code)).toEqual({ ok: true });
    expect((await rooms.messagesFor(first!, code))?.room.state).toBe("choosing");
  });
});

describe("an error", () => {
  it.each(["/SECRET", "/api/SECRET?x=SECRET", "/%zzSECRET"])("doesn't repeat the address %s", async (url) => {
    const { app } = start();

    const response = await app.inject(url);

    expectError(response, url.includes("%") ? 400 : 404, "invalid_request");
  });

  it("inside the server is only a code, and the logs say where it happened", async () => {
    const { lines, post, store } = start();
    store.placeOf = () => Promise.reject(new Error("SECRET"));

    expectError(await post(NEW), 500, "server_error");

    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("The server failed");
    expect(lines.join("")).not.toContain("SECRET");
  });
});
