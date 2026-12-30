import { once } from "node:events";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { Browser, endAll, send, until } from "./browser";
import { type Server, sqlite, startedServer } from "./servers";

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
let one: Server;
let two: Server;
beforeAll(async () => {
  smtp = await startSmtp();
  const environment = { EMAIL_URL: smtp.address, EMAIL_FROM: "The game <game@example.com>" };
  [one, two] = await Promise.all([startedServer(environment), startedServer(environment)]);
}, 30_000);
afterAll(async () => {
  await endAll();
  smtp.close();
});

/** Asks a server for a link and opens it, in the same browser. */
async function signIn(browser: Browser, server: Server) {
  const { length } = smtp.emails;
  await browser.askForLink(server, EMAIL);
  const email = smtp.emails[length]!;
  expect(email).toMatch(/^To: ana@example\.com\r$/m);
  expect(email).toMatch(/^From: "?The game"? <game@example\.com>\r$/m);
  expect(email).toContain("Abre este enlace para entrar.");
  const link = /http:\S+/.exec(email)![0];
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

  await until(() => expect(phone.game.summary?.result).toEqual({ winner: "rival", reason: "abandoned" }));
  await until(async () => expect((await phone.me(two)).totals?.simple).toEqual({ wins: 0, losses: 1, draws: 0 }));
  await home.connect(one);
  await home.watch(gameId);
  await until(() => expect(home.game.view.phase).toBe("ended"));

  expect(sqlite("SELECT email, image, language FROM accounts")).toEqual([{ email: EMAIL, image: null, language: "en" }]);
  expect(sqlite("SELECT DISTINCT ip_address, user_agent FROM sessions")).toEqual([{ ip_address: "", user_agent: "" }]);
  expect(JSON.stringify(sqlite("SELECT * FROM finished_games WHERE id = ?", gameId))).not.toContain("account");
}, 60_000);

it("a person who signs out is a guest again", async () => {
  const ana = new Browser();
  await ana.newGame(one);
  await signIn(ana, one);
  expect((await ana.me(one)).type).toBe("account");

  await ana.signOut(one);

  expect(await ana.me(two)).toMatchObject({ type: "guest", returnTo: null, totals: null });
});
