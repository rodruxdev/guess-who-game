import { errorBodySchema, gamePlaceSchema, meSchema } from "@whox-that/core/protocol";
import type { InjectOptions } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryStore, newGames, seen } from "../games/testing";
import { createGuests } from "../players";
import { addGames, createApp } from "./index";

const apps: ReturnType<typeof createApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

function start() {
  const lines: string[] = [];
  const store = new MemoryStore();
  const { games } = newGames({ store });
  const app = createApp({ logLevel: "trace", logTo: { write: (line) => void lines.push(line) }, parts: {} });
  const players = createGuests();
  addGames(app, { games, players });
  apps.push(app);
  const post = (payload: InjectOptions["payload"], headers: Record<string, string> = {}) =>
    app.inject({ method: "POST", url: "/api/games", payload, headers: { host: "game.test", ...headers } });
  return { app, games, players, store, lines, post };
}

const NEW = { opponent: "simple", language: "en" };
const cookieOf = (response: { headers: Record<string, unknown> }) =>
  String(response.headers["set-cookie"]).split(";", 1)[0]!;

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

describe("an error", () => {
  it.each(["/SECRET", "/api/SECRET?x=SECRET", "/%zzSECRET"])("doesn't repeat the address %s", async (url) => {
    const { app } = start();

    const response = await app.inject(url);

    expectError(response, url.includes("%") ? 400 : 404, "invalid_request");
  });

  it("inside the server is only a code, and the logs say where it happened", async () => {
    const { lines, post, store } = start();
    store.lastGameOf = () => Promise.reject(new Error("SECRET"));

    expectError(await post(NEW), 500, "server_error");

    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("The server failed");
    expect(lines.join("")).not.toContain("SECRET");
  });
});
