import { errorBodySchema, gamePlaceSchema, meSchema, roomPlaceSchema } from "@whox-that/core/protocol";
import { CAST } from "@whox-that/core/rival/testing";
import type { InjectOptions } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Place } from "../games";
import { MemoryStore, newGames, seen } from "../games/testing";
import { createGuests } from "../players";
import { MemoryRoomStore, newRooms } from "../rooms/testing";
import { addGames, createApp } from "./index";

const apps: ReturnType<typeof createApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

function start() {
  const lines: string[] = [];
  const places = new Map<string, Place>();
  const store = new MemoryStore(places);
  const { games } = newGames({ store });
  const { rooms } = newRooms({ store: new MemoryRoomStore(places) });
  const app = createApp({ logLevel: "trace", logTo: { write: (line) => void lines.push(line) }, parts: {} });
  const players = createGuests();
  addGames(app, { games, rooms, players });
  apps.push(app);
  const postTo = (url: string) => (payload: InjectOptions["payload"], headers: Record<string, string> = {}) =>
    app.inject({ method: "POST", url, payload, headers: { host: "game.test", ...headers } });
  return {
    app,
    games,
    rooms,
    store,
    lines,
    post: postTo("/api/games"),
    create: postTo("/api/rooms"),
    join: (code: string, headers?: Record<string, string>, payload: InjectOptions["payload"] = {}) =>
      postTo(`/api/rooms/${encodeURIComponent(code)}/join`)(payload, headers),
    players,
    idOf: (cookie: string) => players.recognize(cookie)!.id,
    returnTo: async (cookie: string) =>
      meSchema.parse((await app.inject({ url: "/api/me", headers: { cookie } })).json()).returnTo,
  };
}

const NEW = { opponent: "simple", language: "en" };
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
    const { app } = start();

    const response = await app.inject("/api/me");

    expect(meSchema.parse(response.json())).toEqual({ type: "guest", name: null, aiGamesLeft: 1, returnTo: null });
    expect(response.headers).not.toHaveProperty("set-cookie");
  });

  it("has the unfinished game to go back to, only for its person", async () => {
    const { app, games, players, post } = start();
    const created = await post(NEW);
    const cookie = cookieOf(created);
    const me = async (headers = {}) => meSchema.parse((await app.inject({ url: "/api/me", headers })).json());

    expect((await me({ cookie })).returnTo).toEqual(created.json());
    expect((await me()).returnTo).toBeNull();

    const { id } = players.recognize(cookie)!;
    await games.leave(id, gamePlaceSchema.parse(created.json()).gameId);
    expect((await me({ cookie })).returnTo).toBeNull();
  });
});

describe("POST /api/games", () => {
  it("starts a game and keeps the person in a cookie, which nothing else has", async () => {
    const { games, players, lines, post } = start();

    const response = await post(NEW, { "x-forwarded-proto": "https" });

    expect(response.statusCode).toBe(200);
    const { gameId } = gamePlaceSchema.parse(response.json());
    const { id } = players.recognize(cookieOf(response))!;
    expect(await seen(games, id, gameId)).toMatchObject({ language: "en", view: { phase: "choosing" } });
    expect(response.headers["set-cookie"]).toContain("Secure");
    const secret = cookieOf(response).split("=")[1]!;
    expect(response.body + lines.join("")).not.toContain(secret);
  });

  it("keeps the same person in the next game, where the first turn alternates", async () => {
    const { games, players, post } = start();
    const first = await post(NEW);
    const cookie = cookieOf(first);
    const { gameId: previousGameId } = gamePlaceSchema.parse(first.json());

    const second = await post({ ...NEW, previousGameId }, { cookie });

    expect(cookieOf(second)).toBe(cookie);
    const { id } = players.recognize(cookie)!;
    const firstTurns = await Promise.all(
      [first, second].map(async (response) => (await seen(games, id, gamePlaceSchema.parse(response.json()).gameId)).view.firstTurn),
    );
    expect(new Set(firstTurns).size).toBe(2);
  });

  it("isn't available against the AI yet", async () => {
    const { post } = start();

    expectError(await post({ ...NEW, opponent: "ai" }), 409, "not_available");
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

  it.each(ways)("loses their game against the rival, for %s", async (_what, enter) => {
    const app = start();
    const first = await app.post(NEW);
    const cookie = cookieOf(first);

    const response = await enter(app, cookie);

    expect(await app.returnTo(cookie)).toEqual(response.json());
    const { gameId } = gamePlaceSchema.parse(first.json());
    expect((await seen(app.games, app.idOf(cookie), gameId)).summary?.result).toEqual({ winner: "rival", reason: "abandoned" });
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
