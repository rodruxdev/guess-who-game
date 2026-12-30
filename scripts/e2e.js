/**
 * `npm run test:e2e`: the browser tests, without taking over the computer. with-stores.js gives them a Redis and a
 * SQLite of their own, and removes both afterwards.
 *
 * Without a graphics card, Chromium draws the 3D board with every core it finds. Here the
 * builds, the servers and the browser share a few slow cores, a low priority and a memory cap.
 * It uses the limits that this computer has and says which ones are missing.
 * Extra arguments go to Playwright: `npm run test:e2e -- phone`. Only the number of browsers is fixed.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { constants, cpus, setPriority } from "node:os";
import { fileURLToPath } from "node:url";

const CORES = 4;
const MEMORY_GB = 3;
/** Time to close the browser and the server after Ctrl+C, before they are closed by force. */
const CLOSING_MS = 10_000;

const run = (command, ...args) => spawnSync(command, args, { encoding: "utf8" });
const works = (command, ...args) => run(command, ...args).status === 0;

/** The efficiency cores of Intel hybrid processors, as in "8-15". */
const EFFICIENCY_CORES = "/sys/devices/cpu_atom/cpus";

function pickCores() {
  if (existsSync(EFFICIENCY_CORES)) {
    const all = readFileSync(EFFICIENCY_CORES, "utf8")
      .trim()
      .split(",")
      .flatMap((range) => {
        const [first, last = first] = range.split("-").map(Number);
        return Array.from({ length: last - first + 1 }, (_, i) => first + i);
      });
    return all.slice(-CORES).join(",");
  }
  // At least half of a small computer stays free.
  const count = Math.min(CORES, Math.max(1, Math.floor(cpus().length / 2)));
  return Array.from({ length: count }, (_, i) => cpus().length - count + i).join(",");
}

const unit = `whox-that-e2e-${process.pid}`;
const memoryCap = [
  "systemd-run",
  ...["--user", "--scope", "--quiet", "--collect"],
  ...["-p", `MemoryHigh=${MEMORY_GB - 1}G`, "-p", `MemoryMax=${MEMORY_GB}G`, "-p", "MemorySwapMax=0"],
];
/** Asks the kernel, because systemd accepts the cap even where it does nothing. */
const readCap = 'cat "/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)/memory.max"';

const cores = pickCores();
const hasMemoryCap =
  run(memoryCap[0], ...memoryCap.slice(1), "sh", "-c", readCap).stdout?.trim() === String(MEMORY_GB * 1024 ** 3);
const hasCores = works("taskset", "-c", cores, "true");
const hasIdleDisk = works("ionice", "-c", "3", "true");

const limits = [
  // Chromium would ask the session bus for a scope of its own, outside the cap.
  ...(hasMemoryCap ? [...memoryCap, `--unit=${unit}`, "env", "DBUS_SESSION_BUS_ADDRESS=disabled:"] : []),
  ...(hasCores ? ["taskset", "-c", cores] : []),
  ...(hasIdleDisk ? ["ionice", "-c", "3"] : []),
];
const used = [
  "one browser at a time",
  "low priority",
  hasCores && `cores ${cores}`,
  hasMemoryCap && `up to ${MEMORY_GB} GB of memory`,
];
const missing = [
  !hasCores && "cores (it needs taskset), so it may use all of them",
  !hasMemoryCap && "memory (it needs systemd with a user session)",
  !hasIdleDisk && "disk priority (it needs ionice)",
];
console.log(`Limits: ${used.filter(Boolean).join(", ")}.`);
if (missing.some(Boolean)) console.log(`Not limited here: ${missing.filter(Boolean).join("; ")}.`);

// Everything started from here inherits it.
setPriority(constants.priority.PRIORITY_LOW);

const playwright = fileURLToPath(import.meta.resolve("@playwright/test/cli"));
const web = fileURLToPath(new URL("../apps/web", import.meta.url));
const [command, ...args] = [
  ...limits,
  ...[process.execPath, playwright, "test", `--config=${web}`, ...process.argv.slice(2), "--workers=1"],
];
// In a group of its own, so that Ctrl+C reaches it once: from here.
const tests = spawn(command, args, { stdio: "inherit", detached: true });

/** Everything the tests have started, also what runs in groups of its own. */
function startedBy(root) {
  const parents = (run("ps", "-A", "-o", "pid=,ppid=").stdout ?? "")
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/).map(Number));
  const found = [root];
  // Grows while it is read, so it reaches the children of the children.
  for (const pid of found) found.push(...parents.filter(([, parent]) => parent === pid).map(([child]) => child));
  return found;
}

let toClose = [];
// Without the unit of the cap to close at once, this is the only trace of them if the tests are killed.
if (!hasMemoryCap) setInterval(() => (toClose = startedBy(tests.pid)), 3000).unref();

function closeByForce() {
  if (hasMemoryCap) run("systemctl", "--user", "kill", "--signal=SIGKILL", `${unit}.scope`);
  for (const pid of toClose) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // It has already closed.
    }
  }
}

let isStopping = false;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    // npm repeats the Ctrl+C that also comes from the terminal.
    if (isStopping) return;
    isStopping = true;
    toClose = startedBy(tests.pid);
    // Playwright closes the browser and the server, and then itself.
    tests.kill("SIGINT");
    setTimeout(closeByForce, CLOSING_MS);
  });
}

tests.on("exit", (code, signal) => {
  if (signal && !isStopping) {
    const reason = hasMemoryCap ? ` They may have needed more than the ${MEMORY_GB} GB they can use.` : "";
    console.error(`Something closed the tests before they finished (${signal}).${reason}`);
  }
  closeByForce();
  process.exit(code ?? 1);
});
