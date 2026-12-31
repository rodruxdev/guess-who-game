import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { expectNoLeak } from "../src/games/testing";
import { Browser, endAll, openSocket, send, until } from "./browser";
import { FINE, health, redisCable, redisCli, type Server, sqlite, startedServer, stopped } from "./servers";

const ASK = { type: "ask", text: "Is it female?" } as const;
const failed = (code: string) => ({ ok: false, error: { code } });
const WITHOUT_AI = {
  ai_model: null,
  ai_prompt_version: null,
  ai_calls: null,
  ai_failures: null,
  ai_input_tokens: null,
  ai_output_tokens: null,
  ai_cost: null,
  ai_simple_took_over: null,
};

/** Waits for the line of a game in SQLite. */
const finishedGame = (id: string, timeout?: number) =>
  until(() => {
    const [line] = sqlite("SELECT * FROM finished_games WHERE id = ?", id);
    expect(line).toBeDefined();
    return line;
  }, timeout);

let one: Server;
let two: Server;
beforeAll(async () => {
  [one, two] = await Promise.all([startedServer(), startedServer()]);
}, 30_000);
afterAll(endAll);

/** They run at the same time, because the rival takes its time to think. */
describe.concurrent("a game through the server", { timeout: 80_000 }, () => {
  it.each([1, 2, 3, 4])("goes from the first request to the end (%i)", async () => {
    const ana = new Browser();
    const gameId = await ana.enter(one);
    expect((await ana.me(one)).returnTo).toEqual({ gameId });

    const { view, summary } = await ana.playUntil((game) => game.view.phase === "ended");

    expectNoLeak(ana.games);
    expect(summary?.secrets.player).toBe(view.own.secret);
    expect((await ana.me(two)).returnTo).toBeNull();
    const { winner, reason } = summary!.result;
    expect(await finishedGame(gameId)).toEqual({
      id: gameId,
      ended_at: expect.any(Number) as unknown,
      rival: "simple",
      call_mode: 0,
      language: "en",
      winner: winner === "player" ? "person" : winner,
      reason,
      turns: view.turnNumber,
      ...WITHOUT_AI,
    });
    // The connection stays open for the next game.
    const next = await ana.newGame(two, gameId);
    await ana.watch(next);
    await until(() => expect(ana.game.id).toBe(next));
    expect(ana.game.view.firstTurn).not.toBe(view.firstTurn);
  });

  it("can be left, and then it is a loss", async () => {
    const ana = new Browser();
    await ana.enter(one);

    expect(await send(ana.socket, "leave", {})).toEqual({ ok: true });

    await until(() => expect(ana.game.summary?.result).toEqual({ winner: "rival", reason: "surrender" }));
  });

  it("is also kept when its server can't open SQLite, because another one does it", async () => {
    const without = await startedServer({ DATABASE_URL: "file:/missing/whox-that.db" });
    const ana = new Browser();
    const gameId = await ana.enter(without);
    await ana.untilMyTurn();

    expect(await send(ana.socket, "leave", {})).toEqual({ ok: true });

    await until(() => expect(ana.game.view.phase).toBe("ended"));
    // It looks at what is missing 30 seconds after its start, and then every 5 minutes.
    await startedServer();
    expect(await finishedGame(gameId, 40_000)).toMatchObject({ winner: "rival", reason: "surrender" });
  });

  it("applies the actions in the order they were sent, without waiting for each reply", async () => {
    const ana = new Browser();
    await ana.enter(one);
    const turns = Array.from({ length: 21 }, (_, index) => index % 2 === 0);

    const replies = await Promise.all(
      turns.map((down) => send(ana.socket, "act", { action: { type: "setCard", position: 7, down } })),
    );

    expect(replies).toEqual(turns.map(() => ({ ok: true })));
    await until(() => expect(ana.game.version).toBe(1 + turns.length));
    expect(ana.game.view.own.cards[7]!.down).toBe(true);
  });

  it("comes back complete after the connection drops in the rival's turn", async () => {
    const ana = new Browser();
    const gameId = await ana.enter(one);
    const { version } = await ana.untilMyTurn();
    await ana.act(ASK);

    ana.socket.io.engine.close();
    await until(() => expect(ana.socket.connected).toBe(false));
    await until(() => expect(ana.socket.connected).toBe(true));
    const { length } = ana.games;
    await ana.watch(gameId);

    // The game comes before the reply to `watch`.
    expect(ana.games.length).toBeGreaterThan(length);
    expect(await ana.settled(version)).toMatchObject({ view: { phase: "reviewing" } });
    const questions = ana.game.view.history.filter((entry) => entry.type === "question" && entry.text === ASK.text);
    expect(questions).toMatchObject([{ answers: [expect.any(String)] }]);
  });

  it("is seen in one server while another one works on it, and the first connection is closed", async () => {
    const ana = new Browser();
    const gameId = await ana.enter(one);
    const { version } = await ana.untilMyTurn();
    const first = ana.socket;
    await ana.act(ASK);

    await ana.connect(two);
    await ana.watch(gameId);

    expect(await ana.settled(version)).toMatchObject({ view: { phase: "reviewing" } });
    await until(() => expect(first.connected).toBe(false));
    expect(ana.closed).toEqual(["opened_elsewhere"]);
    // It doesn't connect again by itself.
    expect(first.active).toBe(false);
    expect(ana.socket.connected).toBe(true);
  });

  it("closes the first connection also when both are in the same server", async () => {
    const ana = new Browser();
    const gameId = await ana.enter(one);
    const first = ana.socket;

    await ana.connect(one);

    await until(() => expect(first.active).toBe(false));
    expect(ana.closed).toEqual(["opened_elsewhere"]);
    await ana.watch(gameId);
  });

  it("goes on in another server at once when the first one stops", async () => {
    const old = await startedServer();
    const ana = new Browser();
    const gameId = await ana.enter(old);
    const { version, view: before } = await ana.untilMyTurn();
    const first = ana.socket;
    await ana.act(ASK);
    await ana.act({ type: "setCard", position: 5, down: !before.own.cards[5]!.down });

    expect(await stopped(old)).toEqual({ code: 0, isFast: true });
    // A browser connects again by itself.
    expect(first.active).toBe(true);
    first.disconnect();
    await ana.connect(two);
    await ana.watch(gameId);

    const { view } = await ana.settled(version, 6_000);
    expect(view.phase).toBe("reviewing");
    expect(view.history.slice(before.history.length)).toMatchObject([{ text: ASK.text, answers: [expect.any(String)] }]);
    expect(view.own.cards[5]!.down).toBe(!before.own.cards[5]!.down);
  });

  it("goes on in another server when the first one dies, without losing or repeating anything", async () => {
    const dying = await startedServer();
    const ana = new Browser();
    const gameId = await ana.enter(dying);
    const { version, view: before, messages } = await ana.untilMyTurn();
    await ana.act(ASK);

    dying.server.kill("SIGKILL");
    ana.socket.disconnect();
    await ana.connect(two);
    await ana.watch(gameId);
    await until(() => expect(ana.game.rivalTyping).toBe(true));
    await ana.act({ type: "setCard", position: 5, down: !before.own.cards[5]!.down });

    const { view, messages: after } = await ana.settled(version, 35_000);
    expect(view.phase).toBe("reviewing");
    expect(view.history.slice(before.history.length)).toMatchObject([{ text: ASK.text, answers: [expect.any(String)] }]);
    expect(view.own.cards[5]!.down).toBe(!before.own.cards[5]!.down);
    expect(after.slice(messages.length)).toMatchObject([{ role: "player" }, { role: "rival" }]);
  });

  it("goes on after Redis goes away and returns", async () => {
    const cable = await redisCable();
    const server = await startedServer({ REDIS_URL: cable.url });
    const ana = new Browser();
    const gameId = await ana.enter(server);
    const beforeAsking = await ana.untilMyTurn();
    await ana.act(ASK);
    const { version } = await ana.settled(beforeAsking.version);

    cable.cut();
    await until(async () => expect(await send(ana.socket, "act", { action: { type: "accept" } })).toEqual(failed("server_error")));
    expect((await fetch(`${server.address}/api/me`, { headers: { cookie: ana.cookie } })).status).toBe(500);
    // Another server, which still has Redis, ends the game. This one can't hear it.
    await ana.newGame(two);
    await cable.join();

    // It arrives without asking for it.
    await until(() => expect(ana.game).toMatchObject({ id: gameId, view: { phase: "ended" } }));
    expect(ana.game.version).toBeGreaterThan(version);
    expect(ana.socket.connected).toBe(true);
  });

  it("keeps only one unfinished game when a person starts several at the same time in both servers", async () => {
    const ana = new Browser();
    await ana.newGame(one);

    const ids = await Promise.all([one, two, one, two].map((server) => ana.newGame(server)));

    await ana.connect(one);
    const phases = [];
    for (const id of ids) {
      await ana.watch(id);
      await until(() => expect(ana.game.id).toBe(id));
      phases.push(ana.game.view.phase);
    }
    expect(phases.filter((phase) => phase !== "ended")).toHaveLength(1);
  });
});

describe.concurrent("the server refuses", { timeout: 20_000 }, () => {
  it("another person in a game, as if it didn't exist", async () => {
    const ana = new Browser();
    const gameId = await ana.enter(one);
    const eve = new Browser();
    await eve.newGame(one);
    await eve.connect(one);

    const answers = [await send(eve.socket, "watch", { gameId }), await send(eve.socket, "watch", { gameId: "none" })];

    expect(answers).toEqual([failed("game_not_found"), failed("game_not_found")]);
    expect(await send(eve.socket, "act", { action: ASK })).toEqual(failed("not_watching"));
    expect(await send(eve.socket, "leave", {})).toEqual(failed("not_watching"));
    await ana.act({ type: "setCard", position: 0, down: true });
    await until(() => expect(ana.game.view.own.upCount).toBe(23));
    expect(eve.games).toEqual([]);
  });

  it("wrong messages, and goes on working", async () => {
    const ana = new Browser();
    const gameId = await ana.newGame(one);
    const socket = await ana.connect(one);
    const wrong: [string, ...unknown[]][] = [
      ["watch"],
      ["watch", null],
      ["watch", "SECRET"],
      ["watch", { gameId, extra: 1 }],
      ["watch", { gameId: "x".repeat(65) }],
      ["act", { action: { type: "abandon" } }],
      ["act", { action: { type: "ask", text: "x".repeat(201) } }],
      ["leave", { extra: 1 }],
      ["dance", {}],
      ["toString", {}],
    ];

    for (const [name, ...data] of wrong) expect(await send(socket, name, ...data)).toEqual(failed("invalid_request"));

    // Without a function to reply to.
    socket.emit("act", null);
    socket.emit("watch");
    expect(await send(socket, "watch", { roomCode: "ABCDEF" })).toEqual(failed("room_not_found"));
    await ana.watch(gameId);
    expect(await send(socket, "act", { action: { type: "endTurn" } })).toEqual({
      ok: false,
      error: { code: "rejected", rejection: { code: "wrong_phase" } },
    });
  });

  it("what a game against the simple rival doesn't have, and the AI without a key of OpenAI", async () => {
    const ana = new Browser();
    expect(await ana.cantPlayAi(one)).toEqual({ status: 409, code: "not_available" });
    await ana.enter(one);

    for (const [name, data] of [
      ["start", {}],
      ["rematch", {}],
      ["report", { messageId: "m3" }],
      ["rivalChoice", { choice: "simple" }],
    ] as const) {
      expect(await send(ana.socket, name, data)).toEqual(failed("not_available"));
    }
  });

  it.each<[string, (ana: Browser) => void]>([
    ["is huge", ({ socket }) => socket.emit("act", { action: { type: "ask", text: "x".repeat(17 * 1024) } })],
    ["has no sense", ({ socket }) => socket.io.engine.write("2[SECRET")],
  ])("a message that %s, by cutting the connection", async (_what, sendIt) => {
    const ana = new Browser();
    const gameId = await ana.enter(one);
    const cut = new Promise((resolve) => ana.socket.once("disconnect", resolve));

    sendIt(ana);

    await cut;
    await until(() => expect(ana.socket.connected).toBe(true));
    await ana.watch(gameId);
    expect(await health(one)).toEqual(FINE);
  });

  it("a connection from another site, without a cookie, or that isn't a websocket", async () => {
    const ana = new Browser();
    await ana.newGame(one);
    const { cookie } = ana;
    const refused = [
      openSocket(one, { extraHeaders: { cookie, origin: "https://other.test" }, reconnection: false }),
      openSocket(one, { reconnection: false }),
      openSocket(one, { extraHeaders: { cookie }, transports: ["polling"], reconnection: false }),
    ];

    await Promise.all(refused.map((socket) => new Promise((resolve) => socket.once("connect_error", resolve))));

    expect(refused.map(({ connected }) => connected)).toEqual([false, false, false]);
  });
});

// Alone, because no other test could start a game meanwhile.
it("starts nothing new while Redis is almost full, and the open games go on", { timeout: 30_000 }, async () => {
  const [ana, eve] = [new Browser(), new Browser()];
  await ana.enter(one);
  /** The server asks Redis every 5 seconds. */
  const soon = { timeout: 8_000, interval: 500 };

  // Redis has 64 MB in these tests.
  await redisCli("SETRANGE", "filler", String(54 * 1024 * 1024), "x");
  try {
    await vi.waitFor(async () => expect(await eve.cantPlayAi(one)).toEqual({ status: 503, code: "server_full" }), soon);
    const [character] = ana.game.characters;
    await ana.act({ type: "choose", character: character!.id });
    expect(await send(ana.socket, "leave", {})).toEqual({ ok: true });
  } finally {
    await redisCli("DEL", "filler");
  }

  await vi.waitFor(() => eve.newGame(one), soon);
  for (const said of ["Redis is almost full", "Redis has room again"]) expect(one.output.logs.split(said)).toHaveLength(2);
});
