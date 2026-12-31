import { createHmac, hkdfSync } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { Browser, endAll, expectPrivate, send, until } from "./browser";
import { startReceiver } from "./receiver";
import { allSaved, REPORTS_KEY, type Server, sqlite, startedServer, stopped } from "./servers";

const EMAIL = "ana@example.com";

/** The text of an email, which can only have some letters and short lines when it travels. */
const readable = (text: string) =>
  Buffer.from(
    text.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_all, code: string) => String.fromCharCode(parseInt(code, 16))),
    "latin1",
  ).toString("utf8");

/** An email server on this computer, which accepts everything. */
async function startSmtp() {
  const emails: string[] = [];
  const server = createServer((socket) => {
    let waiting = "";
    let isEmail = false;
    const say = (line: string) => socket.write(`${line}\r\n`);
    socket.on("error", () => undefined);
    socket.on("data", (part: Buffer) => {
      waiting += part.toString("latin1");
      for (;;) {
        const end = isEmail ? "\r\n.\r\n" : "\r\n";
        const at = waiting.indexOf(end);
        if (at < 0) return;
        const sent = waiting.slice(0, at);
        waiting = waiting.slice(at + end.length);
        if (isEmail) emails.push(readable(sent));
        isEmail = !isEmail && sent === "DATA";
        if (sent === "QUIT") return void socket.end("221 bye\r\n");
        say(isEmail ? "354 go on" : "250 fine");
      }
    });
    say("220 ready");
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  return { emails, address: `smtp://127.0.0.1:${port}`, close: () => server.close() };
}

let smtp: Awaited<ReturnType<typeof startSmtp>>;
let environment: Record<string, string>;
let one: Server;
let two: Server;
beforeAll(async () => {
  smtp = await startSmtp();
  environment = { EMAIL_URL: smtp.address, EMAIL_FROM: "The game <game@example.com>" };
  [one, two] = await Promise.all([startedServer(environment), startedServer(environment)]);
}, 30_000);
afterAll(async () => {
  await endAll();
  smtp.close();
});

/** Asks a server for a link, and returns the one of the email that arrives. */
async function linkFor(browser: Browser, server: Server, address: string) {
  const { length } = smtp.emails;
  await browser.askForLink(server, address);
  const email = smtp.emails[length]!;
  expect(email).toContain(`\r\nTo: ${address}\r\n`);
  expect(email).toMatch(/^From: "?The game"? <game@example\.com>\r$/m);
  expect(email).toContain("Abre este enlace para entrar.");
  return /http:\S+/.exec(email)![0];
}

/** Asks a server for a link and opens it, in the same browser. */
async function signIn(browser: Browser, server: Server) {
  const link = await linkFor(browser, server, EMAIL);
  expect(await browser.openLink(link)).toBe(`${server.address}/play`);
  return link;
}

it("a guest starts a game, signs in with a link by email, and goes on in another browser and another server", async () => {
  const [home, phone] = [new Browser(), new Browser()];
  const gameId = await home.enter(one);
  await home.untilMyTurn();

  const link = await signIn(home, one);

  expect(await home.me(one)).toMatchObject({ type: "account", name: null, returnTo: { gameId }, signIn: ["email"] });
  // The connection is still the one of the guest, who has no game now.
  expect(await send(home.socket, "act", { action: { type: "endTurn" } })).toMatchObject({ ok: false });
  home.socket.disconnect();
  expect(await home.openLink(link)).toBe(`${one.address}/play?error=INVALID_TOKEN`);

  await signIn(phone, two);
  expect((await phone.me(two)).returnTo).toEqual({ gameId });
  await phone.connect(two);
  await phone.watch(gameId);
  await phone.untilMyTurn();
  await phone.press("leave");

  await until(() => expect(phone.game.summary?.result).toEqual({ winner: "rival", reason: "surrender" }));
  await until(async () => expect((await phone.me(two)).totals?.simple).toEqual({ wins: 0, losses: 1, draws: 0 }));
  await home.connect(one);
  await home.watch(gameId);
  await until(() => expect(home.game.view.phase).toBe("ended"));

  // With another key or another form, nobody could find their account again.
  const key = Buffer.from(hkdfSync("sha256", Buffer.from(REPORTS_KEY, "base64"), "", "emails", 32));
  const email = `${createHmac("sha256", key).update(EMAIL).digest("hex")}@code.invalid`;
  expect(sqlite("SELECT email, image, language FROM accounts")).toEqual([{ email, image: null, language: "en" }]);
  expect(sqlite("SELECT DISTINCT ip_address, user_agent FROM sessions")).toEqual([{ ip_address: "", user_agent: "" }]);
  expect(JSON.stringify(sqlite("SELECT * FROM finished_games WHERE id = ?", gameId))).not.toContain("account");
}, 60_000);

it("a guest who opens the link of somebody else keeps the game, and goes on with it after signing out", async () => {
  const [eve, ben] = [new Browser(), new Browser()];
  const gameId = await ben.enter(one);
  await ben.untilMyTurn();
  ben.socket.disconnect();
  const own = await linkFor(ben, one, "ben@example.com");
  const link = await linkFor(eve, one, "eve@example.com");

  expect(await ben.openLink(link)).toBe(`${one.address}/play`);

  expect(await ben.me(one)).toMatchObject({ type: "account", returnTo: null });
  await eve.openLink(await linkFor(eve, two, "eve@example.com"));
  expect(await eve.me(two)).toMatchObject({ type: "account", returnTo: null });
  await ben.signOut(one);
  expect(await ben.me(one)).toMatchObject({ type: "guest", returnTo: { gameId } });
  await ben.connect(one);
  await ben.watch(gameId);
  await ben.press("leave");
  await until(() => expect(ben.game.summary?.result).toEqual({ winner: "rival", reason: "surrender" }));

  // The link that he asked for is still his.
  const next = await ben.newGame(one);
  await ben.openLink(own);
  expect(await ben.me(one)).toMatchObject({ type: "account", returnTo: { gameId: next } });
}, 60_000);

it("a person who signs out is a guest again", async () => {
  const ana = new Browser();
  await ana.newGame(one);
  await signIn(ana, one);
  expect((await ana.me(one)).type).toBe("account");

  await ana.signOut(one);

  expect(await ana.me(two)).toMatchObject({ type: "guest", returnTo: null, totals: null });
});

it("no email is in SQLite, in Redis or in Grafana, also not while its link waits", async () => {
  const receiver = await startReceiver();
  try {
    const server = await startedServer({ ...environment, OTEL_EXPORTER_OTLP_ENDPOINT: receiver.address });
    const zoe = new Browser();
    await zoe.enter(server);
    const expectNoEmail = async (table: string) => {
      const { inSqlite, inRedis } = await allSaved();
      // Both have what this person did.
      expect(inSqlite).toMatch(new RegExp(`"${table}",\\[{[^\\]]*@code\\.invalid`));
      expect(inRedis).toContain("limit:link:email:");
      expect(inSqlite + inRedis).not.toMatch(/zoe@|example\.com/i);
    };

    const link = await linkFor(zoe, server, "Zoe@example.com");
    await expectNoEmail("verifications");
    await zoe.openLink(link);
    await expectNoEmail("accounts");

    expect(await stopped(server)).toMatchObject({ code: 0 });
    const sent = receiver.received.map(({ text }) => text).join("\n");
    expect(sent).toContain("/api/auth/*");
    expectPrivate(sent);
    expect(sent).not.toMatch(/zoe@|example\.com|code\.invalid/i);
  } finally {
    receiver.close();
  }
}, 60_000);
