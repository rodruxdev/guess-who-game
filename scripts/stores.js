/**
 * A real Redis and a real SQLite, only for the tests that run with them.
 *
 * That Redis is the one of compose.yaml, with its limits, but in a project and a port of its own, so it never
 * touches the one that may be open. SQLite is a file in a temporary folder. Both are always removed, also after a
 * failure or Ctrl+C.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import "./development.js";

async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  server.close();
  return port;
}

/**
 * Runs each command after the one before, unless it fails, and then ends this process with its result. They get
 * `REDIS_PORT`, `DATABASE_URL`, and in `SERVER_PORT` a free port for a server.
 */
export async function runWithStores(...commands) {
  const folder = mkdtempSync(join(tmpdir(), "whox-that-test-"));
  const env = {
    ...process.env,
    COMPOSE_PROJECT_NAME: `whox-that-test-${process.pid}`,
    REDIS_PORT: await freePort(),
    SERVER_PORT: await freePort(),
    DATABASE_URL: pathToFileURL(join(folder, "test.db")).href,
  };

  let running;
  /** In a group of its own, so that Ctrl+C reaches it only from here. */
  const run = (command, ...args) =>
    new Promise((resolve) => {
      running = spawn(command, args, {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        env,
        stdio: ["ignore", "inherit", "inherit"],
        detached: true,
      });
      running.on("error", ({ message }) => {
        console.error(message);
        resolve(1);
      });
      running.on("exit", (code) => resolve(code ?? 1));
    });

  let isStopping = false;
  let isCleaning = false;
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      // npm repeats the Ctrl+C that also comes from the terminal.
      if (isStopping) return;
      isStopping = true;
      if (isCleaning) return;
      try {
        process.kill(-running.pid, "SIGTERM");
      } catch {
        // It has already finished.
      }
    });
  }

  let code = 0;
  for (const command of [["docker", "compose", "up", "--detach", "--wait", "redis"], ...commands]) {
    if (code === 0 && !isStopping) code = await run(...command);
  }
  isCleaning = true;
  const removed = await run("docker", "compose", "down", "--volumes", "--timeout", "1");
  rmSync(folder, { recursive: true, force: true });
  process.exit(isStopping ? 130 : code || removed);
}
