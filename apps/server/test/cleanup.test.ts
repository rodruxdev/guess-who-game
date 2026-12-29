import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const SCRIPT = fileURLToPath(new URL("../../../scripts/test-server.js", import.meta.url));

/** Takes the place of npm, npx and docker, and writes when it starts and when it ends. */
const COMMAND = `#!/bin/sh
echo "start $*" >> "$CALLS"
case "$*" in *down*) sleep 1;; esac
echo "end $*" >> "$CALLS"
`;
const DOWN = "compose down --volumes --timeout 1";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "whox-that-cleanup-"));
  for (const name of ["npm", "npx", "docker"]) await writeFile(join(folder, name), COMMAND, { mode: 0o755 });
});
afterEach(() => rm(folder, { recursive: true }));

it("npm run test:server always finishes removing Redis, also with several Ctrl+C", async () => {
  const calls = join(folder, "calls");
  const script = spawn(process.execPath, [SCRIPT], {
    env: { ...process.env, PATH: `${folder}:${process.env.PATH}`, CALLS: calls },
    stdio: "ignore",
  });
  const ended = once(script, "exit");
  await vi.waitFor(async () => expect(await readFile(calls, "utf8")).toContain(`start ${DOWN}`), { timeout: 5_000 });

  for (let times = 0; times < 3; times++) {
    script.kill("SIGINT");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  expect(await ended).toEqual([130, null]);
  expect(await readFile(calls, "utf8")).toContain(`end ${DOWN}`);
});
