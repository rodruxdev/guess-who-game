// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CAST } from "@whox-that/core/rival/testing";
import { createGameSession, type GameSessionOptions } from "./gameSession";
import { adapterFor, FakeHttp, FakeSocket, gameMessage, guest, roomMessage } from "./testing";
import type { ErrorReport } from "./types";

const GAME = { gameId: "game-1" };
const NEXT = { gameId: "game-2" };
const ROOM = { roomCode: "AB2XYZ" };
const REFUSED = (code: string) => ({ error: { code } });

let http: FakeHttp;
let socket: FakeSocket;
let reports: ErrorReport[];
beforeEach(() => {
  http = new FakeHttp();
  socket = new FakeSocket();
  reports = [];
});

const newSession = (options: Partial<GameSessionOptions> = {}) =>
  createGameSession({
    adapter: adapterFor(),
    fetch: http.fetch,
    io: () => socket,
    onError: (report) => reports.push(report),
    ...options,
  });
/** Lets the page know what has just happened. */
const settle = () => new Promise((resolve) => setTimeout(resolve));
async function answer(body: unknown, status?: number): Promise<void> {
  http.answer(body, status);
  await settle();
}
async function reply(body: unknown): Promise<void> {
  socket.reply(body);
  await settle();
}
const asked = () => http.sent.map(({ path, body }) => (body ? [path, body] : path));
const sent = () => socket.sent.map(({ name, data }) => [name, data]);

async function atHome(returnTo: typeof GAME | typeof ROOM | null = null, options?: Partial<GameSessionOptions>) {
  const session = newSession(options);
  session.goHome();
  await answer(guest(returnTo));
  return session;
}

/** In this game, and the server has accepted it. */
async function playing(options?: Partial<GameSessionOptions>) {
  const session = await atHome(GAME, options);
  session.resume();
  socket.open();
  socket.receive("game", gameMessage());
  await reply({ ok: true });
  return session;
}

describe("the home screen", () => {
  it("asks who the person is each time, and never connects by itself", async () => {
    const { goHome, getSnapshot } = newSession();
    expect(asked()).toEqual([]);
    goHome();
    expect(getSnapshot()).toMatchObject({ me: null, place: null, entering: { status: "no" } });
    await answer(guest(GAME));
    expect(getSnapshot().me).toEqual({ ok: true, value: guest(GAME) });
    goHome();
    expect(getSnapshot().me).toBeNull();
    await answer(REFUSED("server_error"), 500);
    expect(getSnapshot().me).toEqual({ ok: false, code: "server_error" });
    expect(asked()).toEqual(["/api/me", "/api/me"]);
    expect(socket.attempts).toBe(0);
  });

  it("ignores an answer that is late", async () => {
    const { goHome, getSnapshot } = newSession();
    goHome();
    goHome();
    http.sent[0]!.answer(Response.json(guest(GAME)));
    await settle();
    expect(getSnapshot().me).toBeNull();
    await answer(guest());
    expect(getSnapshot().me).toEqual({ ok: true, value: guest() });
  });

  it("goes back to the game that the server says, and only with one", async () => {
    const without = await atHome();
    without.resume();
    expect(socket.attempts).toBe(0);
    const { resume, getSnapshot } = await atHome(GAME);
    resume();
    expect(getSnapshot()).toMatchObject({ place: GAME, connection: "connecting" });
    socket.open();
    expect(sent()).toEqual([["watch", GAME]]);
  });
});

describe("a new game", () => {
  it("is asked with HTTP, which gives the cookie, and then watched", async () => {
    const { newGame, getSnapshot } = await atHome();
    void newGame("simple", "pt");
    void newGame("simple", "pt");
    expect(asked()).toEqual(["/api/me", ["/api/games", { opponent: "simple", language: "pt" }]]);
    expect(getSnapshot().entering).toEqual({ status: "asking" });
    expect(socket.attempts).toBe(0);
    await answer(GAME);
    expect(getSnapshot()).toMatchObject({ entering: { status: "no" }, place: GAME, connection: "connecting" });
    socket.open();
    const game = gameMessage();
    socket.receive("game", game);
    await reply({ ok: true });
    expect(getSnapshot()).toMatchObject({ connection: "connected", game });
  });

  it("says why it was refused, until the next try", async () => {
    const { newGame, getSnapshot } = await atHome();
    void newGame("simple", "en");
    await answer(REFUSED("server_full"), 503);
    expect(getSnapshot()).toMatchObject({ entering: { status: "refused", code: "server_full" }, place: null });
    void newGame("simple", "en");
    expect(getSnapshot().entering).toEqual({ status: "asking" });
    expect(reports).toEqual([]);
  });

  it.each(["no_ai_games_left", "ai_budget_spent", "not_available"])(
    "can't have the AI: %s, so none is left, and the simple rival can still play",
    async (code) => {
      const { newGame, getSnapshot } = await atHome();
      void newGame("ai", "es");
      expect(asked().at(-1)).toEqual(["/api/games", { opponent: "ai", language: "es" }]);
      await answer(REFUSED(code), 409);
      expect(getSnapshot()).toMatchObject({ entering: { status: "withoutAi", code }, me: { value: { aiGamesLeft: 0 } } });
      void newGame("simple", "es");
      expect(getSnapshot().entering).toEqual({ status: "asking" });
      expect(asked().at(-1)).toEqual(["/api/games", { opponent: "simple", language: "es" }]);
    },
  );

  it("keeps the AI games that are left when something else fails", async () => {
    const { newGame, getSnapshot } = await atHome();
    void newGame("ai", "en");
    await answer(REFUSED("server_full"), 503);
    expect(getSnapshot()).toMatchObject({ entering: { status: "refused" }, me: { value: { aiGamesLeft: 1 } } });
  });

  it("may have started without an answer, so it asks what there is to go back to", async () => {
    const { newGame, resume, getSnapshot } = await atHome();
    void newGame("simple", "en");
    http.sent.at(-1)!.fail();
    await settle();
    expect(getSnapshot()).toMatchObject({ entering: { status: "refused", code: "unreachable" }, me: null });
    await answer(guest(GAME));
    expect(getSnapshot().me).toMatchObject({ value: { returnTo: GAME } });
    // Or the old error would appear again at the end of this game.
    resume();
    expect(getSnapshot().entering).toEqual({ status: "no" });
  });

  it("after another one says which, and uses the same connection", async () => {
    const { newGame, getSnapshot } = await playing();
    void newGame("simple", "en");
    expect(asked().at(-1)).toEqual(["/api/games", { opponent: "simple", language: "en", previousGameId: "game-1" }]);
    expect(getSnapshot().game?.id).toBe("game-1");
    await answer(NEXT);
    expect(getSnapshot()).toMatchObject({ place: NEXT, game: null });
    expect(sent().at(-1)).toEqual(["watch", NEXT]);
    expect(socket.attempts).toBe(1);
  });

  it("isn't entered if the person has gone home meanwhile", async () => {
    const { newGame, goHome, getSnapshot } = await atHome();
    void newGame("simple", "en");
    const request = http.sent.at(-1)!;
    goHome();
    request.answer(Response.json(GAME));
    await settle();
    expect(getSnapshot()).toMatchObject({ entering: { status: "no" }, place: null });
    expect(socket.attempts).toBe(0);
  });
});

describe("a game", () => {
  it("sends what the person does, and gives the reply of the server", async () => {
    const { act } = await playing();
    const replied = act({ type: "endTurn" });
    expect(sent().at(-1)).toEqual(["act", { action: { type: "endTurn" } }]);
    const refusal = { ok: false, error: { code: "rejected", rejection: { code: "not_your_turn" } } };
    await reply(refusal);
    expect(await replied).toEqual(refusal);
    expect(reports).toEqual([]);
  });

  it.each([
    ["chooseRival", "simple", "rivalChoice", { choice: "simple" }],
    ["chooseRival", "tryAgain", "rivalChoice", { choice: "tryAgain" }],
    ["reportAnswer", "m5", "report", { messageId: "m5", reason: "wrong_answer" }],
  ] as const)("sends %s with %s, and gives the reply of the server", async (name, value, message, data) => {
    const session = await playing();
    const replied = (session[name] as (value: string) => Promise<unknown>)(value);
    expect(sent().at(-1)).toEqual([message, data]);
    const refusal = { ok: false, error: { code: "not_available" } };
    await reply(refusal);
    expect(await replied).toEqual(refusal);
  });

  it.each([
    ["act", { type: "endTurn" }],
    ["chooseRival", "simple"],
    ["reportAnswer", "m5"],
  ] as const)("closes if the server no longer has it: %s", async (name, value) => {
    const { getSnapshot, ...session } = await playing();
    void (session[name] as (value: unknown) => Promise<unknown>)(value);
    await reply({ ok: false, error: { code: "game_not_found" } });
    expect(sent().at(-1)).toEqual(["watch", GAME]);
    await reply({ ok: false, error: { code: "game_not_found" } });
    expect(getSnapshot().closed).toBe("game_not_found");
  });

  it.each(["goHome", "stop"] as const)("waits in the server after %s, without the message that loses it", async (leave) => {
    const session = await playing();
    session[leave]();
    expect(session.getSnapshot()).toMatchObject({ place: null, game: null, connection: "none", me: null });
    expect(socket.active).toBe(false);
    expect(sent()).toEqual([["watch", GAME]]);
    expect(asked()).toHaveLength(leave === "goHome" ? 2 : 1);
  });
});

describe("a friend room", () => {
  const SETTINGS = { timerMinutes: null, callMode: false, nickname: "koala" } as const;

  /** In a room where the friend is too, and the server has accepted it. */
  async function inRoom() {
    const session = await atHome(ROOM);
    session.resume();
    socket.open();
    socket.receive("room", roomMessage());
    socket.receive("game", gameMessage());
    await reply({ ok: true });
    return session;
  }

  it.each<[string, (session: ReturnType<typeof newSession>) => Promise<boolean>, unknown]>([
    ["created", ({ newRoom }) => newRoom(SETTINGS), ["/api/rooms", SETTINGS]],
    ["joined", ({ joinRoom }) => joinRoom("ab2xyz", "koala"), ["/api/rooms/AB2XYZ/join", { nickname: "koala" }]],
  ])("is %s with HTTP, and then watched", async (_, enter, request) => {
    const session = await atHome();
    const entered = enter(session);
    void enter(session);
    expect(asked()).toEqual(["/api/me", request]);
    expect(session.getSnapshot().entering).toEqual({ status: "asking" });
    await answer(ROOM);
    expect(await entered).toBe(true);
    socket.open();
    expect(sent()).toEqual([["watch", ROOM]]);
    const room = roomMessage();
    socket.receive("room", room);
    await reply({ ok: true });
    expect(session.getSnapshot()).toMatchObject({ place: ROOM, connection: "connected", room, entering: { status: "no" } });
  });

  it.each(["room_not_found", "room_full"])("isn't entered with %s, and the former game goes on", async (code) => {
    const { joinRoom, getSnapshot } = await playing();
    const entered = joinRoom("AB2XYZ", null);
    await answer(REFUSED(code), 409);
    expect(await entered).toBe(false);
    expect(getSnapshot()).toMatchObject({ entering: { status: "refused", code }, place: GAME, connection: "connected" });
    expect(sent()).toEqual([["watch", GAME]]);
  });

  it.each(["start", "rematch"] as const)("sends %s, and gives the reply of the server", async (name) => {
    const session = await inRoom();
    const replied = session[name]();
    expect(sent().at(-1)).toEqual([name, {}]);
    const refusal = { ok: false, error: { code: "not_available" } };
    await reply(refusal);
    expect(await replied).toEqual(refusal);
    expect(session.getSnapshot().place).toEqual(ROOM);
  });

  it.each([{ ok: true }, { ok: false, error: { code: "room_not_found" } }])("is left when the server replies %j", async (body) => {
    const { leaveRoom, getSnapshot } = await inRoom();
    void leaveRoom();
    expect(sent().at(-1)).toEqual(["leave", {}]);
    expect(getSnapshot().place).toEqual(ROOM);
    await reply(body);
    if (!body.ok) await settle();
    expect(getSnapshot()).toMatchObject({ place: null, room: null, me: null, closed: null });
    expect(socket.active).toBe(false);
  });

  it("isn't left if the server couldn't do it", async () => {
    const { leaveRoom, getSnapshot } = await inRoom();
    void leaveRoom();
    await reply({ ok: false, error: { code: "server_error" } });
    expect(getSnapshot()).toMatchObject({ place: ROOM, connection: "connected" });
  });

  it("can be gone back to when the person goes home without a connection", async () => {
    const { leaveRoom, getSnapshot } = await inRoom();
    socket.lose();
    await leaveRoom();
    expect(sent()).toEqual([["watch", ROOM]]);
    expect(getSnapshot().place).toBeNull();
    await answer(guest(ROOM));
    expect(getSnapshot().me).toMatchObject({ value: { returnTo: ROOM } });
  });

  it("closes if the server no longer has it", async () => {
    const { rematch, getSnapshot } = await inRoom();
    void rematch();
    await reply({ ok: false, error: { code: "room_not_found" } });
    await reply({ ok: false, error: { code: "room_not_found" } });
    expect(getSnapshot().closed).toBe("room_not_found");
  });

  it("says what time it is in the server", async () => {
    const { serverNow } = await inRoom();
    socket.receive("room", roomMessage({ version: 2, sentAt: 90_000 }));
    expect(serverNow()).toBeGreaterThanOrEqual(90_000);
    expect(serverNow()).toBeLessThan(100_000);
  });
});

describe("an account", () => {
  const BACK = "/play/?from=sign-in";

  it.each<[string, (session: ReturnType<typeof newSession>) => Promise<unknown>, unknown, object]>([
    [
      "a link by email",
      ({ askForLink }) => askForLink("ana@example.com", "pt", BACK),
      ["/api/auth/sign-in/magic-link", { email: "ana@example.com", callbackURL: BACK, metadata: { language: "pt" } }],
      { status: true },
    ],
    [
      "the address of GitHub",
      ({ signInWith }) => signInWith("github", BACK),
      ["/api/auth/sign-in/social", { provider: "github", callbackURL: BACK }],
      { url: "https://github.com/login", redirect: true },
    ],
  ])("starts with %s, and the person is still who they were", async (_, ask, request, value) => {
    const session = await atHome(GAME);
    const { me } = session.getSnapshot();
    const answered = ask(session);
    expect(asked()).toEqual(["/api/me", request]);
    await answer(value);
    expect(await answered).toEqual({ ok: true, value });
    expect(asked()).toHaveLength(2);
    expect(session.getSnapshot().me).toBe(me);
  });

  it.each([
    ["signOut", "/api/auth/sign-out"],
    ["deleteAccount", "/api/auth/delete-user"],
  ] as const)("ends with %s: the connection of the account closes, and the person is asked again", async (name, path) => {
    const session = await playing();
    const ended = session[name]();
    expect(asked().at(-1)).toEqual([path, {}]);
    expect(session.getSnapshot().connection).toBe("connected");
    await answer({ success: true });
    expect(await ended).toMatchObject({ ok: true });
    expect(socket.active).toBe(false);
    expect(session.getSnapshot()).toMatchObject({ place: null, game: null, me: null });
    expect(asked().at(-1)).toBe("/api/me");
    await answer(guest(NEXT));
    session.resume();
    expect(socket.attempts).toBe(2);
    socket.open();
    expect(sent().at(-1)).toEqual(["watch", NEXT]);
  });

  it.each(["signOut", "deleteAccount"] as const)("is still there if %s fails", async (name) => {
    const session = await playing();
    const ended = session[name]();
    await answer(REFUSED("server_error"), 500);
    expect(await ended).toEqual({ ok: false, code: "server_error" });
    expect(session.getSnapshot()).toMatchObject({ place: GAME, connection: "connected" });
    expect(asked()).toHaveLength(2);
    expect(reports).toEqual([]);
  });

  it("reports what the server refuses, such as with a wrong PUBLIC_URL, without the email", async () => {
    const session = await atHome();
    void session.askForLink("ana@example.com", "en", BACK);
    await answer(REFUSED("invalid_request"), 400);
    expect(reports).toEqual([{ code: "invalid_request" }]);
  });
});

describe("the snapshot", () => {
  it("is the same object until something changes", async () => {
    const { subscribe, getSnapshot } = await playing();
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    const before = getSnapshot();
    expect(getSnapshot()).toBe(before);
    socket.receive("game", gameMessage({ version: 2 }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getSnapshot()).not.toBe(before);
    unsubscribe();
    socket.receive("game", gameMessage({ version: 3 }));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("the cards of the home screen", () => {
  const PICTURE = "https://pictures.test/a.png";
  const withPictures = adapterFor(CAST, {
    resolvePictures: (cards) =>
      Promise.resolve({ characters: cards.map((card) => ({ ...card, pictureUrl: PICTURE })), failures: [] }),
  });

  it("are 24, with pictures, and stay the same", async () => {
    const { goHome, getSnapshot } = await atHome(null, { adapter: withPictures });
    const { homeCards } = getSnapshot();
    expect(new Set(homeCards.map(({ id }) => id)).size).toBe(24);
    expect(homeCards.every(({ pictureUrl }) => pictureUrl === PICTURE)).toBe(true);
    goHome();
    await settle();
    expect(getSnapshot().homeCards).toBe(homeCards);
  });

  it("are drawn the next time if they failed", async () => {
    const loadSet = vi.fn(() => withPictures.loadSet()).mockRejectedValueOnce(new Error("no file"));
    const { goHome, getSnapshot } = await atHome(null, { adapter: { ...withPictures, loadSet } });
    expect(getSnapshot().homeCards).toEqual([]);
    expect(reports).toEqual([{ code: "cards_not_loaded" }]);
    goHome();
    await settle();
    expect(getSnapshot().homeCards).toHaveLength(24);
  });

  it.each<[string, GameSessionOptions["adapter"]["resolvePictures"]]>([
    ["none", () => Promise.reject(new Error("offline"))],
    ["not all", (cards) => Promise.resolve({ characters: [...cards], failures: [{ characterId: CAST[0]!.id, reason: "request-failed" }] })],
  ])("have names when %s of the pictures arrived", async (_, resolvePictures) => {
    const { getSnapshot } = await atHome(null, { adapter: adapterFor(CAST, { resolvePictures }) });
    expect(getSnapshot().homeCards).toHaveLength(24);
    expect(reports).toEqual([{ code: "pictures_not_loaded" }]);
  });
});

describe("a report", () => {
  it.each(["invalid_request", "not_watching"])("says that the page sent something wrong: %s", async (code) => {
    const { act } = await playing();
    void act({ type: "ask", text: "Is it Mira?" });
    await reply({ ok: false, error: { code } });
    expect(reports).toEqual([{ code }]);
  });

  it("also says it of a new game", async () => {
    const { newGame } = await atHome();
    void newGame("simple", "en");
    await answer(REFUSED("invalid_request"), 400);
    expect(reports).toEqual([{ code: "invalid_request" }]);
  });

  it("can't break the game when the reporter itself fails", async () => {
    const onError = vi.fn(() => {
      throw new Error("The reporter is down");
    });
    const { act, getSnapshot } = await playing({ onError });
    void act({ type: "endTurn" });
    await reply({ ok: false, error: { code: "not_watching" } });
    expect(onError).toHaveBeenCalled();
    await reply({ ok: true });
    expect(getSnapshot().connection).toBe("connected");
  });
});
