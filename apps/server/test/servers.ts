import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { connect, createServer } from "node:net";
import type { AddressInfo, Socket } from "node:net";
import { fileURLToPath } from "node:url";
import { expect, vi } from "vitest";

/** `npm run test:server` builds the server, starts a Redis and gives this port. */
export const REDIS_PORT = Number(process.env.REDIS_PORT);
export const REDIS_URL = `redis://127.0.0.1:${REDIS_PORT}`;
const MAIN = fileURLToPath(new URL("../dist/main.js", import.meta.url));

/** The server asks another website for the pictures. In these tests, that one never answers. */
const WITHOUT_INTERNET = "data:text/javascript,globalThis.fetch = () => new Promise(() => {})";

const started: ChildProcess[] = [];
export function killServers() {
  for (const server of started.splice(0)) server.kill("SIGKILL");
}

export async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  return port;
}

/** The built server as a process of its own. */
export async function startServer(environment: Record<string, string> = {}) {
  const port = await freePort();
  const server = spawn(process.execPath, ["--import", WITHOUT_INTERNET, MAIN], {
    env: { PORT: String(port), REDIS_URL, ...environment },
  });
  started.push(server);
  const output = { logs: "", errors: "" };
  server.stdout.on("data", (text: Buffer) => (output.logs += text.toString()));
  server.stderr.on("data", (text: Buffer) => (output.errors += text.toString()));
  const exitCode = once(server, "close").then(([code]) => code as number | null);
  return { server, port, address: `http://127.0.0.1:${port}`, output, exitCode };
}
export type Server = Awaited<ReturnType<typeof startServer>>;

export async function health({ address }: Pick<Server, "address">) {
  const response = await fetch(`${address}/health`);
  return { status: response.status, body: await response.json() };
}
export const FINE = { status: 200, body: { status: "ok" } };
export const WITHOUT_REDIS = { status: 503, body: { status: "unavailable", failing: ["redis"] } };

export const healthBecomes = (server: Server, expected: typeof FINE | typeof WITHOUT_REDIS) =>
  vi.waitFor(async () => expect(await health(server)).toEqual(expected), { timeout: 25_000, interval: 100 });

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

/** Goes between a server and Redis, so a test can cut only that connection. */
export async function redisCable() {
  const sockets = new Set<Socket>();
  const front = createServer((socket) => {
    const redis = connect(REDIS_PORT, "127.0.0.1");
    for (const end of [socket, redis]) {
      sockets.add(end);
      end.on("error", () => undefined).on("close", () => {
        sockets.delete(end);
        socket.destroy();
        redis.destroy();
      });
    }
    socket.pipe(redis).pipe(socket);
  }).listen(0, "127.0.0.1");
  await once(front, "listening");
  const { port } = front.address() as AddressInfo;
  return {
    url: `redis://127.0.0.1:${port}`,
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
