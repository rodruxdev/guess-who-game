/** `npm run play`: plays in a terminal against a running server, through the same messages as a browser. */
import { readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stdin, stdout } from "node:process";
import { clearScreenDown, cursorTo, moveCursor } from "node:readline";
import { createInterface } from "node:readline/promises";
import { TIMER_MINUTES } from "@whox-that/core/game";
import {
  errorBodySchema,
  gamePlaceSchema,
  type GameMessage,
  meSchema,
  type Reply,
  replySchema,
  roomPlaceSchema,
  toBrowserSchemas,
} from "@whox-that/core/protocol";
import { NICKNAMES } from "@whox-that/core/shared";
import { io, type Socket } from "socket.io-client";
import type { z } from "zod";
import { type Message, read } from "./commands";
import { news } from "./news";
import { readOptions } from "./options";
import { CLOSED, explain } from "./refusals";
import { type Place, type Situation, withGame, withRoom } from "./situation";

function optionsOrExit() {
  try {
    return readOptions(process.argv.slice(2));
  } catch (error) {
    console.error((error as Error).message);
    return process.exit(1);
  }
}
const { server, cookieFile } = optionsOrExit();

/* ---- The terminal ---- */

const terminal = createInterface({ input: stdin, output: stdout });
/** Also after Ctrl+C or Ctrl+D. */
terminal.on("close", () => {
  stdout.write("\n");
  process.exit();
});
let isAsking = false;

function quit(code: number): never {
  process.exitCode = code;
  terminal.close();
  process.exit();
}

/** Writes above what the person is typing, which stays as it was. */
function say(...lines: readonly string[]): void {
  if (lines.length === 0) return;
  // A long text takes several rows. The terminal expects them again below the new lines.
  const { rows } = terminal.getCursorPos();
  moveCursor(stdout, 0, -rows);
  cursorTo(stdout, 0);
  clearScreenDown(stdout);
  // A friend could send characters that control the terminal.
  const safe = lines.map((line) => line.replace(/\p{Cc}/gu, " "));
  stdout.write(`${safe.join("\n")}\n${"\n".repeat(rows)}`);
  if (isAsking) terminal.prompt(true);
}

async function ask(question: string, signal?: AbortSignal): Promise<string> {
  isAsking = true;
  try {
    return (await terminal.question(question, { signal })).trim();
  } finally {
    isAsking = false;
  }
}

/** Repeats the question until the answer is one of these. Enter takes the first one. */
async function choose<const T extends string>(question: string, options: readonly [T, ...T[]]): Promise<T> {
  for (;;) {
    const typed = (await ask(`${question} [${options.join(", ")}]: `)).toLowerCase();
    const chosen = typed === "" ? options[0] : options.find((option) => option === typed);
    if (chosen !== undefined) return chosen;
  }
}

/* ---- HTTP ---- */

const cookiePath = join(tmpdir(), cookieFile);
/** Whoever has it is this person, so it is never written on the screen. */
let cookie = await readFile(cookiePath, "utf8").catch(() => "");

async function keepCookie(response: Response): Promise<void> {
  const received = response.headers.get("set-cookie")?.split(";", 1)[0];
  if (!received || received === cookie) return;
  cookie = received;
  try {
    // A new file, because an existing one would keep its permissions.
    await rm(cookiePath, { force: true });
    await writeFile(cookiePath, cookie, { flag: "wx", mode: 0o600 });
  } catch {
    say("Your cookie couldn't be saved, so you can't come back after closing this.");
  }
}

/** With a body it is a POST. Null after a failure, which it has already explained. */
async function request<T>(schema: z.ZodType<T>, path: string, body?: object): Promise<T | null> {
  let response: Response;
  try {
    response = await fetch(`${server}${path}`, {
      method: body ? "POST" : "GET",
      headers: { cookie, ...(body && { "content-type": "application/json" }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    say(`Nobody answers at ${server}. Start the server with "npm run dev:server".`);
    return null;
  }
  const answer: unknown = await response.json().catch(() => null);
  const right = schema.safeParse(answer);
  if (right.success) {
    await keepCookie(response);
    return right.data;
  }
  const refused = errorBodySchema.safeParse(answer);
  say(refused.success ? explain(refused.data.error, null) : `What answers at ${server} isn't the server of this game.`);
  return null;
}

/* ---- The menu ---- */

const askLanguage = () => choose("Language of the chat", ["en", "es", "pt"]);

/** After another game, it is its rematch. */
async function newGame(opponent: "ai" | "simple", previous: GameMessage | null): Promise<Place | null> {
  const language = previous?.language ?? (await askLanguage());
  return request(gamePlaceSchema, "/api/games", { opponent, language, previousGameId: previous?.id });
}

async function askNickname() {
  const typed = await choose("Your nickname", ["none", ...NICKNAMES]);
  return typed === "none" ? null : typed;
}

async function newRoom(): Promise<Place | null> {
  const language = await askLanguage();
  const callMode = (await choose("Call mode, without chat or turns", ["no", "yes"])) === "yes";
  const timer = callMode ? "none" : await choose("Minutes for each step", ["none", ...TIMER_MINUTES.map(String)]);
  const timerMinutes = TIMER_MINUTES.find((minutes) => String(minutes) === timer) ?? null;
  return request(roomPlaceSchema, "/api/rooms", { language, callMode, timerMinutes, nickname: await askNickname() });
}

async function joinRoom(): Promise<Place | null> {
  const code = await ask("Code of the room: ");
  if (code === "") return null;
  return request(roomPlaceSchema, `/api/rooms/${encodeURIComponent(code)}/join`, { nickname: await askNickname() });
}

async function choosePlace(): Promise<Place> {
  const me = await request(meSchema, "/api/me");
  if (!me) return quit(1);
  if (me.returnTo) {
    say("You are still in a game or a room. If you start another one, you leave it.");
    if ((await choose("Go on with it", ["yes", "no"])) === "yes") return me.returnTo;
  }
  for (;;) {
    say(
      "1. Play against the simple rival",
      "2. Play against the AI, if the server has a key of OpenAI",
      "3. Create a room",
      "4. Join a room with its code",
      "5. Quit",
    );
    const choice = await choose("What do you want to do", ["1", "2", "3", "4", "5"]);
    if (choice === "5") return quit(0);
    const starts = { 1: () => newGame("simple", null), 2: () => newGame("ai", null), 3: newRoom, 4: joinRoom };
    const place = await starts[choice]();
    if (place) return place;
  }
}

/* ---- The socket ---- */

const socket: Socket = io(server, { transports: ["websocket"], autoConnect: false });
/** Stops the current game or room in this terminal. Null in the menu. */
let playing: AbortController | null = null;
let now: Situation;
/** Between the clock of the server and the one of this computer. */
let clockGap = 0;
let isLost = false;

async function send({ name, data }: Message): Promise<Reply> {
  try {
    return replySchema.parse(await socket.timeout(5_000).emitWithAck(name, data));
  } catch {
    return { ok: false, error: { code: "server_error" } };
  }
}

/** Back to the menu. */
function goOut(reason: string): void {
  say(reason);
  playing?.abort();
  playing = null;
}

/** Asks for everything about the place, also after each new connection. */
async function watch(): Promise<void> {
  const started = playing;
  const reply = await send({ name: "watch", data: now.place });
  // With another connection, this runs again.
  if (!started || playing !== started || !socket.connected) return;
  if (reply.ok) {
    if (isLost) say("Connected again.");
    isLost = false;
    return;
  }
  const reason = explain(reply.error, null);
  if (reply.error.code !== "server_error") return goOut(reason);
  say(reason);
  setTimeout(() => {
    if (playing === started && socket.connected) void watch();
  }, 3_000);
}

/** The messages that arrive in the menu are about a former place. */
function on<T>(name: string, schema: z.ZodType<T>, handle: (message: T) => void): void {
  socket.on(name, (sent: unknown) => {
    if (!playing) return;
    const message = schema.safeParse(sent);
    if (message.success) handle(message.data);
    else say(`The server sent a message that this terminal can't read: "${name}".`);
  });
}

function learn(next: Situation): void {
  if (next === now) return;
  const lines = news(now, next);
  now = next;
  clockGap = now.at - Date.now();
  say(...lines);
}
on("room", toBrowserSchemas.room, (room) => learn(withRoom(now, room)));
on("game", toBrowserSchemas.game, (game) => learn(withGame(now, game)));
on("closed", toBrowserSchemas.closed, ({ reason }) => goOut(CLOSED[reason]));

/** Socket.IO tries again by itself. */
function lose(): void {
  if (!playing || isLost) return;
  isLost = true;
  say("There is no connection with the server. Trying again...");
}
socket.on("disconnect", lose);
socket.on("connect_error", lose);
socket.on("connect", () => {
  if (playing) void watch();
});

/* ---- A game or a room ---- */

/** False if the server refused one, and then the others aren't sent. */
async function sendAll(messages: readonly Message[]): Promise<boolean> {
  for (const message of messages) {
    // Otherwise Socket.IO would keep it, and send it before the server knows what this person watches.
    if (!socket.connected) {
      say("There is no connection now, so nothing was sent.");
      return false;
    }
    const reply = await send(message);
    const isOffensive = !reply.ok && reply.error.code === "may_be_offensive";
    now = { ...now, offensive: isOffensive && message.name === "act" ? message.data.action : null };
    if (reply.ok) continue;
    say(explain(reply.error, now.game));
    return false;
  }
  return true;
}

/** Until the person goes out. Returns the next place after a rematch against the simple rival. */
async function play(place: Place): Promise<Place | null> {
  now = { place, room: null, game: null, offensive: null, at: 0 };
  playing = new AbortController();
  const { signal } = playing;
  socket.io.opts.extraHeaders = { cookie };
  if (socket.connected) void watch();
  else socket.connect();
  try {
    for (;;) {
      const typed = await ask("> ", signal);
      const { say: lines = [], send: messages = [], then } = read(typed, { ...now, at: Date.now() + clockGap });
      say(...lines);
      if (!(await sendAll(messages)) || !then) continue;
      if (then === "quit") quit(0);
      const next = then === "playAgain" ? await newGame(now.game?.rival.type === "ai" ? "ai" : "simple", now.game) : null;
      if (next || then === "menu") return next;
    }
  } catch (error) {
    if (signal.aborted) return null;
    throw error;
  } finally {
    playing = null;
  }
}

say("Commands start with /, and /help shows them. In a list of options, Enter takes the first one.");
let next: Place | null = null;
for (;;) next = await play(next ?? (await choosePlace()));
