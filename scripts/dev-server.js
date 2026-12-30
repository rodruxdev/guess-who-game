/** `npm run dev:server`: after each change, Vite builds the server again and Node restarts it. */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import "./development.js";

const root = fileURLToPath(new URL("../apps/server", import.meta.url));

let server;
// Node stops watching a file that is deleted, so Vite must write over it.
const watcher = await build({ root, build: { watch: {}, emptyOutDir: false } });
watcher.on("event", ({ code }) => {
  if (code !== "END" || server) return;
  // The option keeps the previous lines on the screen.
  server = spawn(process.execPath, ["--watch", "--watch-preserve-output", "dist/main.js"], {
    cwd: root,
    stdio: "inherit",
  });
});

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    if (!server) process.exit();
    server.once("exit", () => process.exit());
    server.kill("SIGTERM");
  });
}
