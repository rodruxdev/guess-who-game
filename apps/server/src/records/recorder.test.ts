import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Archive, Entry, FinishedGame, Outbox, Report } from "./entries";
import { createRecorder } from "./recorder";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const GAME: FinishedGame = {
  type: "game",
  id: "1b9d",
  endedAt: 1,
  rival: "friend",
  callMode: false,
  language: null,
  winner: null,
  reason: "unknown_answers",
  turns: 3,
};
const REPORT: Report = {
  type: "report",
  id: "1b9d/m3",
  reportedAt: 1,
  reason: null,
  language: "en",
  text: "SECRET",
};

/** A recorder with these entries in its outbox. */
function start(...entries: Entry[]) {
  const waiting = new Set(entries);
  const some = vi.fn<Outbox["some"]>(() => Promise.resolve([...waiting]));
  const outbox: Outbox = { some, remove: (entry) => Promise.resolve(void waiting.delete(entry)) };
  const kept: Entry[] = [];
  const keep = vi.fn<Archive["keep"]>((entry) => Promise.resolve(void kept.push(entry)));
  const forgetReports = vi.fn<Archive["forgetReports"]>(() => Promise.resolve());
  const forgetSessions = vi.fn<Archive["forgetSessions"]>(() => Promise.resolve());
  const logs: object[] = [];
  const log = { error: (details: object) => void logs.push(details) };
  const recorder = createRecorder({ outbox, archive: { keep, forgetReports, forgetSessions }, now: Date.now, log });
  return { recorder, waiting, kept, some, keep, forgetReports, forgetSessions, logs };
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers({ fakeNodeBuiltins: true });
});
afterEach(() => {
  vi.useRealTimers();
});

it("moves what it receives from the outbox to the archive", async () => {
  const { recorder, waiting, kept, logs } = start(GAME, REPORT);

  recorder.deliver([GAME, REPORT]);
  await pass(0);

  expect(kept).toEqual([GAME, REPORT]);
  expect([...waiting]).toEqual([]);
  expect(logs).toEqual([]);
});

it("tries again every 30 seconds while the archive fails, and says it once, without the entry", async () => {
  const { recorder, waiting, kept, keep, logs } = start(REPORT);
  keep.mockRejectedValueOnce(new Error("no")).mockRejectedValueOnce(new Error("no"));
  recorder.run();
  recorder.deliver([REPORT]);

  await pass(30 * SECOND);

  expect(keep).toHaveBeenCalledTimes(2);
  expect([...waiting]).toEqual([REPORT]);
  expect(logs).toEqual([{ err: expect.any(Error) as Error, entry: "report" }]);

  await pass(30 * SECOND);

  expect(kept).toEqual([REPORT]);
  expect([...waiting]).toEqual([]);
  await recorder.stop();
});

it("looks at an empty outbox every 5 minutes, and soon again if it can't or if something waits there", async () => {
  const { recorder, waiting, kept, some, keep } = start();
  recorder.run();

  await pass(5 * MINUTE);
  expect(some).toHaveBeenCalledTimes(1);
  await pass(MINUTE);
  expect(some).toHaveBeenCalledTimes(2);

  // Without Redis.
  some.mockRejectedValueOnce(new Error("no"));
  await pass(5 * MINUTE);
  expect(some).toHaveBeenCalledTimes(4);

  keep.mockRejectedValueOnce(new Error("no"));
  waiting.add(GAME);
  recorder.deliver([GAME]);
  await pass(30 * SECOND);
  expect(kept).toEqual([GAME]);

  // It never gives all of them at once.
  waiting.add(REPORT);
  some.mockResolvedValueOnce([GAME]);
  await pass(MINUTE);
  expect(kept).toEqual([GAME, GAME, REPORT]);
  await recorder.stop();
});

it("keeps the other entries when one always fails", async () => {
  const { recorder, waiting, kept, keep } = start(GAME, REPORT);
  keep.mockImplementation((entry) =>
    entry === GAME ? Promise.reject(new Error("no")) : Promise.resolve(void kept.push(entry)),
  );
  recorder.run();

  await pass(30 * SECOND);

  expect(kept).toEqual([REPORT]);
  expect([...waiting]).toEqual([GAME]);
  await recorder.stop();
});

it("ends the look after 3 failures, and goes on with the next one", async () => {
  const entries = [1, 2, 3, 4, 5].map((id) => ({ ...REPORT, id: `${id}/m3` }));
  const { recorder, waiting, keep } = start(...entries);
  for (let failures = 0; failures < 3; failures++) keep.mockRejectedValueOnce(new Error("no"));
  recorder.run();

  await pass(30 * SECOND);
  expect(keep).toHaveBeenCalledTimes(3);
  await pass(30 * SECOND);

  expect([...waiting]).toEqual([]);
  await recorder.stop();
});

it("deletes the reports of 30 days ago and the old sessions when it starts and every hour, and soon again if that fails", async () => {
  const { recorder, forgetReports, forgetSessions, logs } = start();
  const startedAt = Date.now();
  forgetReports.mockRejectedValueOnce(new Error("no"));
  recorder.run();

  await pass(HOUR);
  expect(forgetReports.mock.calls).toEqual([[startedAt - 30 * DAY], [startedAt + 30 * SECOND - 30 * DAY]]);
  expect(forgetSessions.mock.calls).toEqual([[startedAt + 30 * SECOND]]);
  expect(logs).toHaveLength(1);

  await pass(30 * SECOND);
  expect(forgetReports).toHaveBeenCalledTimes(3);
  await recorder.stop();
});

it("waits for what is on its way before it stops, and does nothing more", async () => {
  const { recorder, waiting, keep } = start(GAME);
  let finish = () => {};
  keep.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  recorder.run();
  recorder.deliver([GAME]);
  let hasStopped = false;

  const stopped = recorder.stop().then(() => (hasStopped = true));
  await pass(0);
  expect(hasStopped).toBe(false);
  finish();
  await stopped;

  expect([...waiting]).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});
