/**
 * `npm run test:server`: the built server as a real process, with a real Redis.
 *
 * That Redis is the one of compose.yaml, with its limits, but in a project and a port of its own.
 * It is always removed, also after a failure or Ctrl+C. Extra arguments go to Vitest.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  server.close();
  return port;
}

const env = {
  ...process.env,
  COMPOSE_PROJECT_NAME: `whox-that-test-${process.pid}`,
  REDIS_PORT: await freePort(),
  SERVER_PORT: await freePort(),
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

const steps = [
  ["npm", "run", "build", "--workspace=@whox-that/server"],
  ["docker", "compose", "up", "--detach", "--wait", "redis"],
  ["npx", "vitest", "run", "--root", "apps/server", "--dir", "apps/server/test", "--no-file-parallelism", ...process.argv.slice(2)],
];
let code = 0;
for (const step of steps) {
  if (code === 0 && !isStopping) code = await run(...step);
}
isCleaning = true;
const removed = await run("docker", "compose", "down", "--volumes", "--timeout", "1");
process.exit(isStopping ? 130 : code || removed);
