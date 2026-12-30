import { expect, it, vi } from "vitest";
import { createIsFull } from "./full";

function start() {
  const clock = { time: 0 };
  const memoryUsed = vi.fn<() => Promise<number | null>>(() => Promise.resolve(0.1));
  const logs: string[] = [];
  const say = (level: string) => (message: string) => void logs.push(`${level}: ${message}`);
  const isFull = createIsFull({ memoryUsed, now: () => clock.time, log: { warn: say("warn"), info: say("info") } });
  /** After the time when it asks again. */
  const later = (used: Promise<number | null>) => {
    clock.time += 5_000;
    memoryUsed.mockReturnValueOnce(used);
    return isFull();
  };
  return { clock, memoryUsed, logs, isFull, later };
}

it("is full from 80% of the memory, and the log says once when it starts and once when it ends", async () => {
  const { logs, later } = start();

  const answers = [];
  for (const used of [0.79, 0.8, 0.99, 1.2, 0.79, 0.5]) answers.push(await later(Promise.resolve(used)));

  expect(answers).toEqual([false, true, true, true, false, false]);
  expect(logs).toEqual([
    "warn: Redis is almost full, so nobody can start a game or a room",
    "info: Redis has room again for new games and rooms",
  ]);
});

it("asks Redis once every 5 seconds, also for many people at the same moment", async () => {
  const { clock, memoryUsed, isFull } = start();

  await Promise.all(Array.from({ length: 50 }, isFull));
  clock.time = 4_999;
  await isFull();
  expect(memoryUsed).toHaveBeenCalledTimes(1);

  clock.time = 5_000;
  await isFull();
  expect(memoryUsed).toHaveBeenCalledTimes(2);
});

it("lets people start if nobody knows how much is used, and doesn't say that there is room", async () => {
  const { logs, later } = start();

  expect(await later(Promise.resolve(null))).toBe(false);
  expect(await later(Promise.resolve(0.9))).toBe(true);
  expect(await later(Promise.reject(new Error("no")))).toBe(false);
  expect(await later(Promise.resolve(0.9))).toBe(true);

  expect(logs).toHaveLength(1);
});
