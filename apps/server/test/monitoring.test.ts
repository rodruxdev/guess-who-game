import { afterAll, afterEach, expect, it } from "vitest";
import { Browser, endAll, expectPrivate, send, until } from "./browser";
import { labelsOf, startReceiver } from "./receiver";
import { freePort, health, type Server, startedServer, stopped } from "./servers";

const refused = (code: string) => ({ ok: false, error: { code } });

/** What nobody may find, besides what each `Browser` knows. */
const HIDDEN = "HIDDEN";
const ENDPOINT = "OTEL_EXPORTER_OTLP_ENDPOINT";

const receivers: Awaited<ReturnType<typeof startReceiver>>[] = [];
afterEach(() => {
  for (const receiver of receivers.splice(0)) receiver.close();
});
afterAll(endAll);

/** A room with names, a chat, a refused link and a report. */
async function playWithFriend(server: Server) {
  const [ana, ben] = [new Browser("Quiet Ana"), new Browser("Loud Ben")];
  const code = await ana.newRoom(server);
  await ana.open(server, code);
  await ben.join(server, code);
  await ben.open(server, code);
  await until(() => expect([ana.room.state, ben.room.state]).toEqual(["choosing", "choosing"]));
  const { characters } = ana.game;
  await ana.act({ type: "choose", character: characters[0]!.id });
  await ben.act({ type: "choose", character: characters[1]!.id });
  await ana.press("start");
  await until(() => expect([ana.game.view.phase, ben.game.view.phase]).toEqual(["asking", "asking"]));

  const [asker, other] = ana.game.view.toAct === "player" ? [ana, ben] : [ben, ana];
  const link = { action: { type: "ask", text: `Is it in ${HIDDEN}.com?` } };
  expect(await send(asker.socket, "act", link)).toEqual(refused("link_not_allowed"));
  await asker.act({ type: "ask", text: "Is it very tall?" });
  await other.press("report");
  await until(() => expect(ana.game.summary?.result.reason).toBe("reported"));
}

async function sendWrongThings(server: Server) {
  const eve = new Browser("Nosy Eve");
  await eve.newGame(server);
  await eve.connect(server);
  expect(await send(eve.socket, HIDDEN, HIDDEN)).toEqual(refused("invalid_request"));
  expect(await send(eve.socket, "watch", { gameId: HIDDEN })).toEqual(refused("game_not_found"));
  expect(await eve.cantJoin(server, "ZZZZZZ")).toEqual({ status: 404, code: "room_not_found" });
  const headers = { "user-agent": HIDDEN, cookie: `other=${HIDDEN}`, "content-type": "application/json" };
  const asked = [
    fetch(`${server.address}/api/${HIDDEN}?name=${HIDDEN}`, { headers }),
    fetch(`${server.address}/api/rooms`, { method: "POST", headers, body: `{${HIDDEN}` }),
  ];
  expect((await Promise.all(asked)).map(({ status }) => status)).toEqual([404, 400]);
}

/** All of them but the ones of the AI, which doesn't play yet. */
const NUMBERS = [
  ...["whox.requests", "whox.request.duration", "whox.connections"],
  ...["whox.games.started", "whox.games.finished", "whox.rooms.created", "whox.rooms.joined", "whox.saves.lost"],
  ...["whox.calls", "whox.call.duration", "whox.texts", "whox.outbox.entries", "whox.redis.memory_used"],
  ...["whox.memory", "whox.event_loop.delay"],
];

/** The labels of the numbers. A step also has the type and the code of its error. */
const ATTRIBUTES = ["entrance", "service", "operation", "result", "error_type", "error_code"];

it("sends the numbers, the traces and the logs of complete games, and nothing private", { timeout: 150_000 }, async () => {
  const receiver = await startReceiver();
  receivers.push(receiver);
  const server = await startedServer({
    [ENDPOINT]: `${receiver.address}/`,
    OTEL_EXPORTER_OTLP_HEADERS: `Authorization=Basic%20${HIDDEN}`,
  });

  const ana = new Browser();
  await ana.enter(server);
  const playing = ana.playUntil(({ view }) => view.phase === "ended");
  const { view } = (await Promise.all([playing, playWithFriend(server), sendWrongThings(server)]))[0];
  // They go once a minute, and the ones of the outbox can't go at the end, because Redis is closed by then.
  await until(() => expect([...receiver.names()].sort()).toEqual([...NUMBERS].sort()), 70_000);
  expect(await stopped(server)).toEqual({ code: 0, isFast: true });

  const { valueOf } = receiver;
  expect(valueOf("whox.games.started", { rival: "friend" })).toBe(1);
  // Ana's and Eve's.
  expect(valueOf("whox.games.started", { rival: "simple" })).toBe(2);
  const { reason } = view.result!;
  // This server also ends what the ones of the other files have left.
  expect(valueOf("whox.games.finished", { rival: "simple", reason, call_mode: false })).toBeGreaterThanOrEqual(1);
  expect(valueOf("whox.games.finished", { rival: "friend", reason: "reported", call_mode: false })).toBe(1);
  expect([valueOf("whox.rooms.created"), valueOf("whox.rooms.joined")]).toEqual([1, 1]);
  expect(valueOf("whox.requests", { operation: "act", result: "link_not_allowed" })).toBe(1);
  expect(valueOf("whox.requests", { operation: "/api/rooms", result: "invalid_request" })).toBe(1);
  expect(valueOf("whox.requests", { operation: "unknown", entrance: "http", result: "invalid_request" })).toBe(1);
  expect(valueOf("whox.requests", { operation: "/health" })).toBeUndefined();
  expect(valueOf("whox.calls", { service: "sqlite", operation: "keep", result: "ok" })).toBeGreaterThanOrEqual(3);

  const spans = receiver.spans();
  const nameOf = (id?: string) => spans.find(({ spanId }) => spanId === id)?.name;
  const inside = new Set(spans.map(({ name, parentSpanId }) => `${nameOf(parentSpanId)} > ${name}`));
  expect(inside).toContain("http /api/rooms > redis roomStore.create");
  expect(inside).toContain("socket start > redis roomStore.save");
  // Nothing contains it.
  expect(inside).toContain("undefined > rival answer");
  const attributes = new Set(spans.flatMap((span) => Object.keys(labelsOf(span.attributes))));
  expect([...attributes].filter((name) => !ATTRIBUTES.includes(name))).toEqual([]);

  const logs = receiver.logs().map((line) => JSON.parse(line) as Record<string, unknown>);
  expect(logs).toContainEqual(expect.objectContaining({ msg: "request", route: "/api/rooms/:code/join", status: 200 }));
  expect(logs).toContainEqual(expect.objectContaining({ msg: "Stopping" }));
  for (const resource of receiver.resources()) {
    expect(Object.keys(resource).sort()).toEqual(["service.instance.id", "service.name", "service.version"]);
  }

  expect(new Set(receiver.received.map(({ path }) => path))).toEqual(new Set(["/v1/metrics", "/v1/traces", "/v1/logs"]));
  expect(new Set(receiver.received.map(({ authorization }) => authorization))).toEqual(new Set([`Basic ${HIDDEN}`]));
  const all = receiver.received.map(({ text }) => text).join("\n");
  expectPrivate(all);
  expect(all).not.toContain(HIDDEN);
  expect(server.output.logs).not.toContain(HIDDEN);
});

it("works the same, and says it once, when nobody is at that address", { timeout: 60_000 }, async () => {
  const server = await startedServer({ [ENDPOINT]: `http://127.0.0.1:${await freePort()}` });
  const ana = new Browser();
  await ana.enter(server);
  await ana.untilMyTurn();

  const told = () => server.output.logs.split("\n").filter((line) => line.includes("The monitoring doesn't arrive"));
  // It tries for 10 seconds.
  await until(() => expect(told().some((line) => line.includes('"what":"logs"'))).toBe(true), 30_000);
  expect((await health(server)).status).toBe(200);
  await ana.act({ type: "ask", text: "Is it female?" });

  expect(await stopped(server)).toEqual({ code: 0, isFast: true });
  for (const line of told()) expect(JSON.parse(line)).toMatchObject({ level: 40, reason: "ECONNREFUSED" });
  for (const what of ["traces", "logs"]) {
    expect(told().filter((line) => line.includes(`"what":"${what}"`)).length).toBeLessThanOrEqual(1);
  }
});
