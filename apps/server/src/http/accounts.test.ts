import { errorBodySchema, gamePlaceSchema, linkSentSchema, meSchema, roomPlaceSchema, signedOutSchema } from "@whox-that/core/protocol";
import type { InjectOptions } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import type { Place } from "../games";
import { MemoryStore, newGames } from "../games/testing";
import { createPlayers } from "../players";
import { newAccounts, PUBLIC_URL, readable, REAL_EMAIL } from "../players/testing";
import { MemoryRoomStore, newRooms } from "../rooms/testing";
import { addAccounts, addGames, createApp, createPlaces } from "./index";
import { errorOf } from "./errors";
import { newLimits } from "./testing";

const EMAIL = "ana@example.com";
const LINK = "/api/auth/sign-in/magic-link";

const apps: ReturnType<typeof createApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

/** A browser that keeps its cookies. */
class Browser {
  readonly cookies = new Map<string, string>();
  /** All that has arrived. */
  readonly received: unknown[] = [];

  constructor(
    private readonly app: ReturnType<typeof createApp>,
    private readonly address = "203.0.113.1",
  ) {}

  async send(method: "GET" | "POST", url: string, payload?: InjectOptions["payload"], origin = PUBLIC_URL) {
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const headers = { host: "game.test", "x-forwarded-for": this.address, cookie, ...(method === "POST" && { origin }) };
    const response = await this.app.inject({ method, url, payload, headers });
    this.received.push(response.headers, response.body);
    for (const { name, value } of response.cookies) {
      if (value === "") this.cookies.delete(name);
      // The value of the header, before anybody decodes it.
      else this.cookies.set(name, encodeURIComponent(value));
    }
    return response;
  }

  askForLink = (email = EMAIL) => this.send("POST", LINK, { email, callbackURL: "/play", metadata: { language: "pt" } });

  async me() {
    return meSchema.parse((await this.send("GET", "/api/me")).json());
  }

  async newGame() {
    return gamePlaceSchema.parse((await this.send("POST", "/api/games", { opponent: "simple", language: "en" })).json());
  }

  async newRoom() {
    const room = { timerMinutes: null, callMode: false };
    return roomPlaceSchema.parse((await this.send("POST", "/api/rooms", room)).json());
  }
}

async function start(options: Parameters<typeof newAccounts>[0] = {}) {
  const lines: string[] = [];
  const places = new Map<string, Place>();
  const { games } = newGames({ store: new MemoryStore(places) });
  const { rooms } = newRooms({ store: new MemoryRoomStore(places) });
  const whereabouts = createPlaces({ games, rooms });
  const { accounts, archive, sent } = await newAccounts({ handOver: whereabouts.handOver, ...options });
  const app = createApp({ logLevel: "trace", logTo: { write: (line) => void lines.push(line) }, proxies: 1, parts: {} });
  apps.push(app);
  /** The code of the error of each request, for who measures them. */
  const errors: unknown[] = [];
  app.addHook("onResponse", (_request, reply, done) => {
    errors.push(errorOf(reply));
    done();
  });
  const { counts, limits } = newLimits();
  const shared = { players: createPlayers(accounts, true), limits, networksKey: Buffer.alloc(32, "k") };
  addAccounts(app, { accounts, ...shared });
  const { ways: signIn } = accounts;
  const isFull = () => Promise.resolve(false);
  addGames(app, { games, rooms, places: whereabouts, signIn, totalsOf: archive.totalsOf, isFull, now: Date.now, ...shared });
  /** The address of the last link, as a browser asks for it. */
  const lastLink = () => sent.at(-1)!.link.replace(PUBLIC_URL, "");
  return { app, archive, errors, lines, counts, sent, lastLink, newBrowser: (address?: string) => new Browser(app, address) };
}

const codeOf = (response: { json: () => unknown }) => errorBodySchema.parse(response.json()).error.code;

describe("signing in by email", () => {
  it("brings the game of the guest to every browser of the account, and the logs and the messages have nothing private", async () => {
    const { lines, sent, lastLink, newBrowser } = await start();
    const [home, phone] = [newBrowser(), newBrowser()];
    const game = await home.newGame();

    expect(linkSentSchema.parse((await home.askForLink()).json())).toEqual({ status: true });
    expect(sent).toMatchObject([{ email: EMAIL, language: "pt" }]);
    const asked = home.cookies.get("__Secure-asked")!;
    const back = await home.send("GET", lastLink());

    expect([back.statusCode, back.headers.location]).toEqual([302, `${PUBLIC_URL}/play`]);
    expect(home.cookies.has("__Secure-asked")).toBe(false);
    expect(await home.me()).toMatchObject({ type: "account", returnTo: game, signIn: ["email"], totals: { simple: { wins: 0 } } });
    await phone.askForLink();
    await phone.send("GET", lastLink());
    expect((await phone.me()).returnTo).toEqual(game);

    const logs = lines.join("");
    expect(logs).toContain('"route":"/api/auth/*"');
    const tokens = sent.map(({ link }) => new URL(link).searchParams.get("token")!);
    expect(readable(logs + JSON.stringify([...home.received, ...phone.received]))).not.toMatch(REAL_EMAIL);
    for (const secret of ["code.invalid", "token=", asked, ...tokens, ...home.cookies.values(), "203.0.113.1"]) {
      expect(logs).not.toContain(secret);
    }
  });

  it("changes nothing if the account already has a game", async () => {
    const { lastLink, newBrowser } = await start();
    const [home, phone] = [newBrowser(), newBrowser()];
    await home.askForLink();
    await home.send("GET", lastLink());
    const own = await home.newGame();
    const other = await phone.newGame();
    const guest = new Map(phone.cookies);

    await phone.askForLink();
    await phone.send("GET", lastLink());

    expect((await phone.me()).returnTo).toEqual(own);
    phone.cookies.clear();
    guest.forEach((value, name) => phone.cookies.set(name, value));
    expect(await phone.me()).toMatchObject({ type: "guest", returnTo: other, totals: null });
  });

  it("leaves the game with the guest if it couldn't bring it, and signing out gives it back", async () => {
    const { lastLink, newBrowser } = await start({ handOver: () => Promise.reject(new Error("no")) });
    const home = newBrowser();
    const game = await home.newGame();
    await home.askForLink();
    await home.send("GET", lastLink());
    expect(await home.me()).toMatchObject({ type: "account", returnTo: null });

    await home.send("POST", "/api/auth/sign-out");

    expect(await home.me()).toMatchObject({ type: "guest", returnTo: game });
  });

  it.each([
    ["game", "nothing", undefined],
    ["game", "a link to his own email", "ben@example.com"],
    ["room", "nothing", undefined],
    ["room", "a link to his own email", "ben@example.com"],
  ] as const)("never takes the %s of a friend who opens the link of somebody else, and who had asked for %s", async (type, _what, own) => {
    const { lines, lastLink, newBrowser } = await start();
    const [eve, ben] = [newBrowser(), newBrowser("198.51.100.1")];
    const place = type === "game" ? await ben.newGame() : await ben.newRoom();
    if (own) await ben.askForLink(own);
    const ownLink = own && lastLink();
    const asked = ben.cookies.get("__Secure-asked");
    await eve.askForLink("eve@example.com");
    const link = lastLink();

    expect((await ben.send("GET", link)).headers.location).toBe(`${PUBLIC_URL}/play`);

    expect(await ben.me()).toMatchObject({ type: "account", returnTo: null });
    // No later request may take it either.
    expect(await ben.me()).toMatchObject({ type: "account", returnTo: null });
    await eve.askForLink("eve@example.com");
    await eve.send("GET", lastLink());
    expect(await eve.me()).toMatchObject({ type: "account", returnTo: null });
    await ben.send("POST", "/api/auth/sign-out");
    expect(await ben.me()).toMatchObject({ type: "guest", returnTo: place });
    for (const secret of ["example.com", asked ?? "asked="]) expect(lines.join("")).not.toContain(secret);
    if (!ownLink) return;
    // His own link still works, and brings it.
    await ben.send("GET", ownLink);
    expect(await ben.me()).toMatchObject({ type: "account", returnTo: place });
    expect((await eve.me()).returnTo).toBeNull();
  });

  it("ends when they sign out, and they are the guest of before", async () => {
    const { lastLink, newBrowser } = await start();
    const home = newBrowser();
    const game = await home.newGame();
    await home.askForLink();
    await home.send("GET", lastLink());
    expect((await home.me()).returnTo).toEqual(game);

    expect(signedOutSchema.parse((await home.send("POST", "/api/auth/sign-out", {})).json())).toEqual({ success: true });

    expect([...home.cookies.keys()]).toEqual(["__Host-guest"]);
    expect(await home.me()).toMatchObject({ type: "guest", returnTo: null });
  });

  it("answers only with a code when it fails, and the log says why", async () => {
    const error = Object.assign(new Error("SECRET"), { code: "EAUTH" });
    const { lines, newBrowser } = await start({ sendLink: () => Promise.reject(error) });

    const browser = newBrowser();
    const response = await browser.askForLink();

    expect([response.statusCode, codeOf(response)]).toEqual([500, "server_error"]);
    expect([...browser.cookies]).toEqual([]);
    expect(lines.join("")).toContain('"code":"EAUTH"');
    expect(lines.join("")).not.toMatch(/SECRET|example\.com/);
  });
});

describe("a link that can't be used", () => {
  it("goes back to the page of the game that asked for it, with the error", async () => {
    const { lastLink, newBrowser } = await start();
    const home = newBrowser();
    const callbackURL = "/guess-who-game/?from=sign-in";
    await home.send("POST", LINK, { email: EMAIL, callbackURL, metadata: { language: "en" } });

    expect((await home.send("GET", lastLink())).headers.location).toBe(`${PUBLIC_URL}${callbackURL}`);
    expect((await home.send("GET", lastLink())).headers.location).toBe(`${PUBLIC_URL}${callbackURL}&error=INVALID_TOKEN`);
  });

  it.each([
    ["the server fails", "server_error", (link: string) => link],
    ["somebody has changed it", "invalid_request", (link: string) => link.replace("%2Fplay", "https%3A%2F%2FSECRET.test")],
  ])("goes to the start of the game when %s, because nobody could read a code there", async (_when, code, change) => {
    const { archive, errors, lines, lastLink, newBrowser } = await start();
    const home = newBrowser();
    await home.askForLink();
    if (code === "server_error") await archive.close();

    const { statusCode, headers } = await home.send("GET", change(lastLink()));

    expect([statusCode, headers.location, headers["cache-control"]]).toEqual([302, `/?error=${code}`, "no-store"]);
    // Whoever measures the requests also knows that it failed.
    expect(errors.at(-1)).toBe(code);
    expect(lines.join("")).not.toMatch(/SECRET|token=/);
  });
});

it("deletes the account, and the browser is the guest of before", async () => {
  const { lastLink, newBrowser } = await start();
  const home = newBrowser();
  await home.askForLink();
  await home.send("GET", lastLink());

  expect(signedOutSchema.safeParse((await home.send("POST", "/api/auth/delete-user", {})).json()).success).toBe(true);

  expect(await home.me()).toMatchObject({ type: "guest", totals: null });
});

describe("the requests of the accounts", () => {
  it.each([
    ["a wrong email", "POST", LINK, { email: "SECRET", metadata: { language: "en" } }, 400],
    ["no language", "POST", LINK, { email: EMAIL }, 400],
    ["another address for the link", "POST", LINK, { email: EMAIL, metadata: { language: "en", to: "SECRET@example.com" } }, 400],
    ["an unknown field", "POST", LINK, { email: EMAIL, metadata: { language: "en" }, name: "SECRET" }, 400],
    ["another site to go back", "POST", LINK, { email: EMAIL, metadata: { language: "en" }, callbackURL: "https://SECRET.test" }, 400],
    ["a way that this server doesn't have", "POST", "/api/auth/sign-in/social", { provider: "google" }, 400],
    ["a password", "POST", "/api/auth/sign-up/email", { email: EMAIL, password: "SECRET", name: "SECRET" }, 404],
    ["what nobody uses", "GET", "/api/auth/get-session", undefined, 404],
    ["the address of a list", "GET", "/api/auth/list-accounts?x=SECRET", undefined, 404],
  ] as const)("refuse %s with a code", async (_what, method, url, payload, status) => {
    const { sent, newBrowser } = await start();

    const response = await newBrowser().send(method, url, payload);

    expect([response.statusCode, codeOf(response)]).toEqual([status, "invalid_request"]);
    expect(response.body).not.toContain("SECRET");
    expect(sent).toEqual([]);
  });

  it("refuse another page", async () => {
    const { sent, newBrowser } = await start();
    const body = { email: EMAIL, metadata: { language: "en" } };

    expect((await newBrowser().send("POST", LINK, body, "https://other.test")).statusCode).toBe(400);
    expect(sent).toEqual([]);
  });

  it("say in the log why they are refused, such as with a wrong PUBLIC_URL", async () => {
    const { lines, sent, newBrowser } = await start({ publicUrl: "https://other.test" });
    const browser = newBrowser();
    // Better Auth only checks the page of who has a cookie.
    await browser.newGame();

    const response = await browser.askForLink();

    expect([response.statusCode, codeOf(response)]).toEqual([400, "invalid_request"]);
    expect(lines.join("")).toContain('"reason":"INVALID_ORIGIN"');
    expect(sent).toEqual([]);
  });

  it("send at most 3 links to an email, 5 for a person and 20 for a network, and nobody can read who they were", async () => {
    const { counts, sent, newBrowser } = await start();
    const statusOf = async (browser: Browser, email: string) => (await browser.askForLink(email)).statusCode;
    for (const last of [1, 2, 3]) expect(await statusOf(newBrowser(`203.0.113.${last}`), EMAIL)).toBe(200);
    expect(await statusOf(newBrowser("203.0.113.4"), "ANA@example.com")).toBe(429);

    const ben = newBrowser("198.51.100.1");
    await ben.newGame();
    for (const index of [1, 2, 3, 4, 5]) expect(await statusOf(ben, `ben${index}@example.com`)).toBe(200);
    expect(await statusOf(ben, "ben6@example.com")).toBe(429);

    for (let index = 0; index < 20; index++) expect(await statusOf(newBrowser("192.0.2.1"), `eve${index}@example.com`)).toBe(200);
    expect(await statusOf(newBrowser("192.0.2.1"), "eve20@example.com")).toBe(429);

    expect(sent).toHaveLength(3 + 5 + 20);
    expect([...counts.keys()].join(" ")).not.toMatch(/@|203\.|198\.|192\./);
  });
});
