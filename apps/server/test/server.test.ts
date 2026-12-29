import { execFile, spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** `npm run test:server` builds the server, starts a Redis and gives these ports. */
const { REDIS_PORT, SERVER_PORT } = process.env;
const MAIN = fileURLToPath(new URL("../dist/main.js", import.meta.url));

const redis = (action: "start" | "stop" | "pause" | "unpause") =>
  promisify(execFile)("docker", ["compose", action, "redis"]);

const started: ChildProcess[] = [];

function startServer(environment: Record<string, string> = {}) {
  const server = spawn(process.execPath, [MAIN], {
    env: { PORT: SERVER_PORT, REDIS_URL: `redis://127.0.0.1:${REDIS_PORT}`, ...environment },
  });
  started.push(server);
  const output = { logs: "", errors: "" };
  server.stdout.on("data", (text: Buffer) => (output.logs += text.toString()));
  server.stderr.on("data", (text: Buffer) => (output.errors += text.toString()));
  const exitCode = once(server, "close").then(([code]) => code as number | null);
  return { server, output, exitCode };
}

async function health() {
  const response = await fetch(`http://127.0.0.1:${SERVER_PORT}/health`);
  return { status: response.status, body: await response.json() };
}
const FINE = { status: 200, body: { status: "ok" } };
const WITHOUT_REDIS = { status: 503, body: { status: "unavailable", failing: ["redis"] } };

const healthBecomes = (expected: typeof FINE | typeof WITHOUT_REDIS) =>
  vi.waitFor(async () => expect(await health()).toEqual(expected), { timeout: 15_000, interval: 100 });

describe("the server", { timeout: 60_000 }, () => {
  beforeEach(() => redis("start"));
  afterEach(() => {
    for (const server of started.splice(0)) server.kill("SIGKILL");
  });

  it("notices when Redis stops and when it returns, and ends with 0 after SIGTERM", async () => {
    const { server, output, exitCode } = startServer();
    await healthBecomes(FINE);

    await redis("stop");
    await healthBecomes(WITHOUT_REDIS);
    await redis("start");
    await healthBecomes(FINE);

    server.kill("SIGTERM");
    expect(await exitCode).toBe(0);
    expect(output.errors).toBe("");
    for (const line of output.logs.trim().split("\n")) expect(() => void JSON.parse(line)).not.toThrow();
  });

  it("starts before Redis, and can end while it waits", async () => {
    await redis("stop");
    const { server, exitCode } = startServer();
    await healthBecomes(WITHOUT_REDIS);

    await redis("start");
    await healthBecomes(FINE);
    await redis("stop");
    await healthBecomes(WITHOUT_REDIS);

    server.kill("SIGINT");
    expect(await exitCode).toBe(0);
  });

  it("answers fast when Redis hangs, and finishes the open requests before it ends", async () => {
    const { server, exitCode } = startServer();
    await healthBecomes(FINE);

    await redis("pause");
    try {
      const start = performance.now();
      const open = health();
      await wait(300);
      server.kill("SIGTERM");
      await wait(300);
      await expect(health()).rejects.toThrow();

      expect(await open).toEqual(WITHOUT_REDIS);
      expect(performance.now() - start).toBeLessThan(2_000);
    } finally {
      await redis("unpause");
    }
    expect(await exitCode).toBe(0);
  });

  it("leaves a connection without answers and makes a new one, also while it receives requests", async () => {
    const { output } = startServer();
    await healthBecomes(FINE);

    await redis("pause");
    try {
      const isLeft = async () => {
        await health();
        expect(output.logs).toContain('"reason":"silence"');
      };
      await vi.waitFor(isLeft, { timeout: 25_000, interval: 100 });
    } finally {
      await redis("unpause");
    }
    await healthBecomes(FINE);
  });

  it("ends with 1 and names a wrong variable", async () => {
    const { output, exitCode } = startServer({ PORT: "secret" });

    expect(await exitCode).toBe(1);
    expect(output).toEqual({ logs: "", errors: "PORT must be a number from 1 to 65535.\n" });
  });
});
