import { type ChildProcess, execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { connect, createServer } from "node:net";
import type { AddressInfo, Socket } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, vi } from "vitest";

/** `npm run test:server` builds the server, starts a Redis, and gives its port, a new SQLite and a key. */
export const REDIS_PORT = Number(process.env.REDIS_PORT);
export const REDIS_URL = `redis://127.0.0.1:${REDIS_PORT}`;
const DATABASE_URL = process.env.DATABASE_URL!;
export const REPORTS_KEY = process.env.REPORTS_KEY!;
/** The file of that SQLite. */
const DATABASE = fileURLToPath(DATABASE_URL);
const MAIN = fileURLToPath(new URL("../dist/main.js", import.meta.url));

/** The server asks another website for the pictures. In these tests, only this computer answers, for a fake OpenAI. */
const ONLY_HERE = `
const { fetch } = globalThis;
globalThis.fetch = (address, options) =>
  new URL(address).hostname === "127.0.0.1" ? fetch(address, options) : new Promise(() => {});
`;
const WITHOUT_INTERNET = `data:text/javascript,${encodeURIComponent(ONLY_HERE)}`;

/** Looks at Redis from outside the server. */
export async function redisCli(...command: string[]) {
  const { stdout } = await promisify(execFile)("docker", ["compose", "exec", "-T", "redis", "redis-cli", ...command]);
  return stdout.trim();
}

/** Looks at SQLite from outside the server. It fails if there is no table yet. */
export function sqlite(query: string, ...values: string[]) {
  const database = new DatabaseSync(DATABASE, { readOnly: true });
  try {
    return database.prepare(query).all(...values).map((row) => ({ ...row }));
  } finally {
    database.close();
  }
}

/** All that SQLite and Redis have now. */
export async function allSaved() {
  const names = sqlite("SELECT name FROM sqlite_master WHERE type = 'table'").map(({ name }) => String(name));
  const read = "{string={'GET',k},hash={'HGETALL',k},list={'LRANGE',k,0,-1},set={'SMEMBERS',k},zset={'ZRANGE',k,0,-1}}";
  const each = `all[#all+1]={k,redis.call(unpack((${read})[redis.call('TYPE',k).ok]))}`;
  const inRedis = await redisCli("EVAL", `local all={} for _,k in ipairs(redis.call('KEYS','*')) do ${each} end return all`, "0");
  return { inSqlite: JSON.stringify(names.map((name) => [name, sqlite(`SELECT * FROM ${name}`)])), inRedis };
}

/** The built server as a process of its own. */
export interface Server {
  readonly server: ChildProcess;
  readonly port: number;
  readonly address: string;
  /** All that it has written. */
  readonly output: { logs: string; errors: string };
  readonly exitCode: Promise<number | null>;
}

const started: Server[] = [];
/** Ends all the servers that were started, and gives what each one wrote, also the ones that had already ended. */
export async function killServers() {
  const ended = started.splice(0);
  for (const { server } of ended) server.kill("SIGKILL");
  await Promise.all(ended.map(({ exitCode }) => exitCode));
  return ended.map(({ output }) => output);
}

export async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  return port;
}

/** As if it were behind a proxy, so each person of a test can come from their own address. Unless the test gives it one, it has no key of OpenAI. */
export async function startServer(environment: Record<string, string> = {}): Promise<Server> {
  const port = await freePort();
  const address = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ["--import", WITHOUT_INTERNET, MAIN], {
    env: { PORT: String(port), PUBLIC_URL: address, REDIS_URL, DATABASE_URL, REPORTS_KEY, PROXIES: "1", ...environment },
  });
  const output = { logs: "", errors: "" };
  server.stdout.on("data", (text: Buffer) => (output.logs += text.toString()));
  server.stderr.on("data", (text: Buffer) => (output.errors += text.toString()));
  const exitCode = once(server, "close").then(([code]) => code as number | null);
  const running = { server, port, address, output, exitCode };
  started.push(running);
  return running;
}

export async function health({ address }: Pick<Server, "address">) {
  const response = await fetch(`${address}/health`);
  return { status: response.status, body: await response.json() };
}
export const FINE = { status: 200, body: { status: "ok" } };
export const WITHOUT_REDIS = { status: 503, body: { status: "unavailable", failing: ["redis"] } };

export const healthBecomes = (server: Server, expected: typeof FINE | typeof WITHOUT_REDIS, timeout = 25_000) =>
  vi.waitFor(async () => expect(await health(server)).toEqual(expected), { timeout, interval: 100 });

export async function startedServer(environment?: Record<string, string>) {
  const server = await startServer(environment);
  await healthBecomes(server, FINE);
  return server;
}

/** Sends SIGTERM and says how it ended. */
export async function stopped({ server, exitCode }: Server) {
  const start = performance.now();
  server.kill("SIGTERM");
  return { code: await exitCode, isFast: performance.now() - start < 3_000 };
}

/** Goes between a server and Redis, so a test can cut or silence only that connection, and see its commands. */
export async function redisCable({ isSilent = false } = {}) {
  const sockets = new Set<Socket>();
  /** A silent one gives no answer, and it never will. */
  const lines: { isSilent: boolean }[] = [];
  /** The names of all that the server has sent. */
  const commands: string[] = [];
  const front = createServer((socket) => {
    const line = { isSilent };
    lines.push(line);
    const redis = connect(REDIS_PORT, "127.0.0.1");
    for (const end of [socket, redis]) {
      sockets.add(end);
      end.on("error", () => undefined).on("close", () => {
        sockets.delete(end);
        socket.destroy();
        redis.destroy();
      });
    }
    socket.on("data", (part) => {
      for (const [, name] of part.toString("latin1").matchAll(/\*\d+\r\n\$\d+\r\n(\w+)\r\n/g)) commands.push(name!);
      if (!line.isSilent) redis.write(part);
    });
    redis.on("data", (part) => line.isSilent || socket.write(part));
  }).listen(0, "127.0.0.1");
  await once(front, "listening");
  const { port } = front.address() as AddressInfo;
  return {
    url: `redis://127.0.0.1:${port}`,
    connected: once(front, "connection"),
    commands,
    /** All the connections go on without an answer. */
    silence() {
      isSilent = true;
      for (const line of lines) line.isSilent = true;
    },
    /** Only to the new ones. */
    answer() {
      isSilent = false;
    },
    cut() {
      front.close();
      for (const socket of sockets) socket.destroy();
    },
    async join() {
      front.listen(port, "127.0.0.1");
      await once(front, "listening");
    },
  };
}
