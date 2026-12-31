import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { fails, says, type SentRequest } from "../src/ai/testing";
import { expectNoLeak, nextAction } from "../src/games/testing";
import { decrypt } from "../src/records";
import { Browser, closeBrowsers, endAll, expectPrivate, send, until } from "./browser";
import { startReceiver } from "./receiver";
import { redisCli, REPORTS_KEY, type Server, sqlite, startedServer, stopped } from "./servers";

const KEY = "sk-not-a-real-key";
const QUESTION = "Does your character own a boat?";
/** The server refuses it, so nobody else may ever see it. */
const EMAIL = "ana@example.com";
/** Where Redis has what the AI has cost today. */
const spentToday = () => `ai:spent:${new Date().toISOString().slice(0, 10)}`;

/** An OpenAI on this computer. It answers and asks well, but it always fails when it has to read an answer. */
async function startOpenAi() {
  const requests: string[] = [];
  const bodies: string[] = [];
  /** The one of the person who plays, in each request. */
  const codes: string[] = [];
  const replyTo = (sent: string) => {
    const { text, safety_identifier } = JSON.parse(sent) as SentRequest;
    bodies.push(sent);
    codes.push(safety_identifier);
    const schema = JSON.stringify(text.format.schema);
    if (schema.includes("doNotFit")) return fails(500, `It failed: ${sent}`);
    if (schema.includes("meaning")) return says({ reply: { type: "answer", meaning: "yes", text: "Yes, of course" } });
    return says({ reply: { type: "ask", text: QUESTION } });
  };
  const server = createServer((request, response) => {
    let sent = "";
    request.on("data", (part: Buffer) => (sent += part.toString()));
    request.on("end", () => {
      requests.push(`${request.url} ${request.headers.authorization}`);
      const reply = replyTo(sent);
      void reply.text().then((text) => {
        response.writeHead(reply.status, { "content-type": "application/json" }).end(text);
      });
    });
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  return { requests, bodies, codes, address: `http://127.0.0.1:${port}/v1`, close: () => server.close() };
}

let openAi: Awaited<ReturnType<typeof startOpenAi>>;
let receiver: Awaited<ReturnType<typeof startReceiver>>;
let server: Server;
const people: Browser[] = [];
const newPerson = () => people[people.push(new Browser()) - 1]!;
beforeAll(async () => {
  openAi = await startOpenAi();
  receiver = await startReceiver();
  const monitoring = { OTEL_EXPORTER_OTLP_ENDPOINT: receiver.address };
  server = await startedServer({ OPENAI_API_KEY: KEY, OPENAI_BASE_URL: openAi.address, ...monitoring });
}, 30_000);
/** Nobody but OpenAI may see its key, or the code that it has for each person. And nobody may see the email. */
afterAll(async () => {
  closeBrowsers();
  // It sends the last things to the monitoring.
  await stopped(server);
  const monitored = receiver.received.map(({ text }) => text).join("\n");
  expect(monitored).toContain("whox.ai.calls");
  expectPrivate(monitored);
  await endAll();
  openAi.close();
  receiver.close();

  const codes = new Set(openAi.codes);
  // Each of them had a game where the AI was asked something.
  expect(codes.size).toBe(people.length);
  for (const code of codes) expect(code).toMatch(/^[\w-]{43}$/);
  const saved = sqlite("SELECT name FROM sqlite_master WHERE type = 'table'").map(({ name }) => sqlite(`SELECT * FROM "${String(name)}"`));
  const told = JSON.stringify([server.output, monitored, saved, people.map(({ games }) => games)]);
  expect(openAi.bodies.join()).toContain("Is it an old one?");
  expect(openAi.bodies.join()).not.toContain(EMAIL);
  for (const secret of [KEY, EMAIL, ...codes]) {
    expect(told).not.toContain(secret);
    expect(people.flatMap(({ secrets }) => secrets)).not.toContain(secret);
  }
}, 30_000);

it("the AI stops after failing 3 times, and the simple rival plays until the end", async () => {
  const ana = newPerson();
  const gameId = await ana.enter(server, "ai");
  expect((await ana.me(server)).aiGamesLeft).toBe(0);

  let game = await ana.settled(-1);
  while (game.view.phase !== "ended") {
    if (game.rival.type === "ai" && game.rival.hasStopped) {
      expect(await send(ana.socket, "rivalChoice", { choice: "simple" })).toEqual({ ok: true });
    } else if (game.rival.type === "ai" && game.view.phase === "answering") {
      await ana.act({ type: "answer", text: "I think so" });
    } else await ana.act(nextAction(game, Math.random));
    game = await ana.settled(game.version);
  }

  expectNoLeak(ana.games);
  expect(ana.games.some(({ rival }) => rival.type === "ai" && rival.hasStopped)).toBe(true);
  expect(game.rival).toEqual({ type: "simple" });
  // This one doesn't count.
  expect((await ana.me(server)).aiGamesLeft).toBe(1);
  expect(new Set(openAi.requests)).toEqual(new Set([`/v1/responses Bearer ${KEY}`]));
  const line = await until(() => {
    const [row] = sqlite("SELECT * FROM finished_games WHERE id = ?", gameId);
    expect(row).toBeDefined();
    return row!;
  });
  expect(line).toMatchObject({
    rival: "ai",
    ai_model: "gpt-6-luna",
    ai_calls: openAi.requests.length,
    ai_failures: 3,
    ai_simple_took_over: 1,
  });
  expect(line.ai_cost).toBeGreaterThan(0);
  expect(Number(await redisCli("GET", spentToday()))).toBe(line.ai_cost);
}, 80_000);

it("a new game can't have the AI when the server has no money for it", async () => {
  const poor = await startedServer({ OPENAI_API_KEY: KEY, OPENAI_BASE_URL: openAi.address, AI_DAILY_USD: "0" });

  expect(await new Browser().cantPlayAi(poor)).toEqual({ status: 503, code: "ai_budget_spent" });
}, 30_000);

it("the report of an answer of the AI is encrypted in SQLite, with the character that it had", async () => {
  const ana = newPerson();
  // A guest only has one against the AI. The first turn alternates, so the game before it has to start with the rival.
  let formerId = await ana.enter(server);
  if (ana.game.view.firstTurn === "player") {
    formerId = await ana.newGame(server, formerId);
    await ana.watch(formerId);
  }
  const gameId = await ana.newGame(server, formerId, "ai");
  await ana.watch(gameId);
  await ana.act({ type: "choose", character: ana.game.characters[0]!.id });
  const withEmail = { type: "ask", text: `Is it an old one? Write to ${EMAIL}` };
  expect(await send(ana.socket, "act", { action: withEmail })).toEqual({ ok: false, error: { code: "contact_details" } });
  await ana.act({ type: "ask", text: "Is it an old one?" });
  await until(() => expect(ana.game.view.phase).toBe("reviewing"));
  const message = ana.game.messages.at(-1)!;

  expect(await send(ana.socket, "report", { messageId: message.id, reason: "wrong_answer" })).toEqual({ ok: true });

  const id = `${gameId}/${message.id}`;
  const report = await until(() => {
    const [row] = sqlite("SELECT * FROM reports WHERE id = ?", id);
    expect(row).toBeDefined();
    return row!;
  });
  expect(report).toMatchObject({ reason: "wrong_answer", language: "en" });
  expect(await send(ana.socket, "leave", {})).toEqual({ ok: true });
  await until(() => expect(ana.game.summary).not.toBeNull());
  const { name } = ana.game.characters.find((character) => character.id === ana.game.summary!.secrets.rival)!;
  const content: unknown = JSON.parse(decrypt(Buffer.from(REPORTS_KEY, "base64"), id, String(report.text)));
  expect(content).toEqual({ character: name, question: "Is it an old one?", answer: "Yes, of course" });

  expect(await ana.cantPlayAi(server)).toEqual({ status: 429, code: "no_ai_games_left" });
}, 30_000);

it("the log warns when the money of the day is almost gone, and only has amounts", async () => {
  // The next call crosses 80% of the 0.16 dollars of each day.
  await redisCli("SET", spentToday(), "127999");
  const ben = newPerson();
  await ben.enter(server, "ai");
  await ben.act({ type: "choose", character: ben.game.characters[0]!.id });
  if (ben.game.view.firstTurn === "player") await ben.act({ type: "ask", text: "Is it an old one?" });

  const text = await until(() => {
    const lines = server.output.logs.split("\n").filter((line) => line.includes("The AI money of today is almost gone"));
    expect(lines).not.toEqual([]);
    return lines[0]!;
  });
  const { spentUsd, percent, ...line } = JSON.parse(text) as Record<string, unknown>;
  expect(line).toMatchObject({ level: 40, limitUsd: 0.16 });
  expect(Object.keys(line).sort()).toEqual(["hostname", "level", "limitUsd", "msg", "pid", "time"]);
  expect(spentUsd).toBeGreaterThan(0.128);
  expect(percent).toBeGreaterThanOrEqual(80);
}, 30_000);
