// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HTTP_STATUS } from "@whox-that/core/protocol";
import { createRequests, type Fetch } from "./requests";

const ME = { type: "guest", name: null, aiGamesLeft: 1, returnTo: { gameId: "game-1" }, signIn: [], totals: null };
const GAME = { opponent: "simple", language: "en" } as const;
const ROOM = { timerMinutes: 2, callMode: false, nickname: "koala" } as const;
const UNREACHABLE = { ok: false, code: "unreachable" };

const answering = (body: unknown, status = 200) => vi.fn<Fetch>(() => Promise.resolve(Response.json(body, { status })));

/** What the browser would send. */
function sentWith(fetch: ReturnType<typeof answering>) {
  const [path, { method, headers, body }] = fetch.mock.lastCall!;
  return { path, method, headers, body: typeof body === "string" ? (JSON.parse(body) as unknown) : body };
}
const post = (path: string, body: object) => ({
  path,
  method: "POST",
  headers: { "content-type": "application/json" },
  body,
});

describe("each request", () => {
  it("asks who the person is", async () => {
    const fetch = answering(ME);
    expect(await createRequests(fetch).getMe()).toEqual({ ok: true, value: ME });
    expect(sentWith(fetch)).toEqual({ path: "/api/me", method: undefined, headers: undefined, body: undefined });
  });

  it("starts a game, also after another one", async () => {
    const fetch = answering({ gameId: "game-2" });
    const game = { ...GAME, previousGameId: "game-1" };
    expect(await createRequests(fetch).newGame(game)).toEqual({ ok: true, value: { gameId: "game-2" } });
    expect(sentWith(fetch)).toEqual(post("/api/games", game));
  });

  it("creates a room", async () => {
    const fetch = answering({ roomCode: "AB2XYZ" });
    expect(await createRequests(fetch).newRoom(ROOM)).toEqual({ ok: true, value: { roomCode: "AB2XYZ" } });
    expect(sentWith(fetch)).toEqual(post("/api/rooms", ROOM));
  });

  it("joins a room with the code as a person types it", async () => {
    const fetch = answering({ roomCode: "AB2XYZ" });
    const joined = await createRequests(fetch).joinRoom(" ab2xyz ", { nickname: "koala" });
    expect(joined).toEqual({ ok: true, value: { roomCode: "AB2XYZ" } });
    expect(sentWith(fetch)).toEqual(post("/api/rooms/AB2XYZ/join", { nickname: "koala" }));
  });

  it.each(["", "..", "AB2XY", "AB2XYZ/../../me"])("doesn't send the code %j, which no room can have", async (code) => {
    const fetch = answering({ roomCode: "AB2XYZ" });
    expect(await createRequests(fetch).joinRoom(code, {})).toEqual({ ok: false, code: "room_not_found" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends a link to an email, and tells nobody else the email", async () => {
    const fetch = answering({ status: true });
    const link = { email: "ana@example.com", callbackURL: "/play/?from=sign-in", metadata: { language: "es" } } as const;
    expect(await createRequests(fetch).askForLink(link)).toEqual({ ok: true, value: { status: true } });
    expect(sentWith(fetch)).toEqual(post("/api/auth/sign-in/magic-link", link));
  });

  it("asks where Google is", async () => {
    const reply = { url: "https://accounts.google.com/x", redirect: true };
    const fetch = answering(reply);
    const way = { provider: "google", callbackURL: "/play/?from=sign-in" } as const;
    expect(await createRequests(fetch).signInWith(way)).toEqual({ ok: true, value: reply });
    expect(sentWith(fetch)).toEqual(post("/api/auth/sign-in/social", way));
  });

  it.each([
    ["signOut", "sign-out", { success: true }],
    ["deleteAccount", "delete-user", { success: true, message: "User deleted" }],
  ] as const)("asks for %s", async (name, path, reply) => {
    const fetch = answering(reply);
    expect(await createRequests(fetch)[name]()).toEqual({ ok: true, value: reply });
    expect(sentWith(fetch)).toEqual(post(`/api/auth/${path}`, {}));
    expect(await createRequests(answering({ success: false }))[name]()).toEqual(UNREACHABLE);
  });
});

describe("a request that fails", () => {
  it.each(Object.entries(HTTP_STATUS))("gives the code %s of the server", async (code, status) => {
    const { newGame } = createRequests(answering({ error: { code } }, status));
    expect(await newGame(GAME)).toEqual({ ok: false, code });
  });

  it.each<[string, Fetch]>([
    ["nobody answers", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["the proxy answers", () => Promise.resolve(new Response("<h1>502 Bad Gateway</h1>", { status: 502 }))],
    ["a page answers, as in GitHub Pages", () => Promise.resolve(new Response("<!doctype html>"))],
    ["the answer has something else", answering({ gameId: "game-1", secret: "id-00" })],
    ["the error has an unknown code", answering({ error: { code: "teapot" } }, 418)],
  ])("is unreachable when %s", async (_, fetch) => {
    expect(await createRequests(fetch).newGame(GAME)).toEqual(UNREACHABLE);
  });
});

describe("a slow server", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** As the one of a browser, which stops when it is told to. */
  const stopped = (signal: RequestInit["signal"]) =>
    new Promise<never>((_, reject) => signal?.addEventListener("abort", () => reject(new Error("Aborted"))));

  it.each<[string, Fetch]>([
    ["nothing", (_, { signal }) => stopped(signal)],
    [
      "only the start of the answer",
      (_, { signal }) => Promise.resolve(Object.assign(new Response(), { json: () => stopped(signal) })),
    ],
  ])("is unreachable after 10 seconds with %s", async (_, fetch) => {
    const done = vi.fn();
    void createRequests(fetch).getMe().then(done);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledExactlyOnceWith(UNREACHABLE);
  });

  it("has more time to send an email, because the server also waits 10 seconds for the email server", async () => {
    const done = vi.fn();
    const link = { email: "ana@example.com", metadata: { language: "en" } } as const;
    void createRequests((_, { signal }) => stopped(signal)).askForLink(link).then(done);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledExactlyOnceWith(UNREACHABLE);
  });

  it("leaves no timer after an answer", async () => {
    await createRequests(answering(ME)).getMe();
    expect(vi.getTimerCount()).toBe(0);
  });
});
