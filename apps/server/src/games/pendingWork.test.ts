import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lookForWork } from "./pendingWork";
import type { Work, WorkStore } from "./store";
import { MemorySaved } from "./testing";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const LEASE = 10 * SECOND;

/** A list of work that several servers share. */
class List extends MemorySaved<{ version: number }, "end"> {
  /** Any server adds it. */
  add = (id: string, inMs: number) => this.planWork(`end:${id}`, Date.now() + inMs);
}

let stopping: AbortController;
beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
  stopping = new AbortController();
});
afterEach(() => {
  stopping.abort();
  vi.useRealTimers();
});

/** A server that looks at this list, and when it did each work. */
function start(store: WorkStore<"end">, doIt?: (work: Work<"end">) => Promise<void>) {
  const done: [string, number][] = [];
  const doWork = (work: Work<"end">) => {
    done.push([work.id, Date.now()]);
    return doIt?.(work) ?? Promise.resolve();
  };
  const log = { error: vi.fn(), warn: vi.fn() };
  void lookForWork({ store, doWork, leaseMs: LEASE, now: Date.now, log, signal: stopping.signal });
  return done;
}
/** Of a list where the work is over when a server does it. */
const finish = (list: List) => (work: Work<"end">) => Promise.resolve(void list.work.delete(`end:${work.id}`));

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

it("looks at an empty list when it starts, and then every 5 minutes", async () => {
  const list = new List();
  const takeWork = vi.spyOn(list, "takeWork");
  start(list);

  await pass(5 * MINUTE);
  expect(takeWork).toHaveBeenCalledTimes(1);
  await pass(55 * MINUTE);

  expect(takeWork).toHaveBeenCalledTimes(12);
});

it("asks nothing until the next work is due, and then does it in a second at most", async () => {
  const list = new List();
  list.add("first", 90_500);
  const takeWork = vi.spyOn(list, "takeWork");
  const done = start(list, finish(list));

  await pass(90 * SECOND);
  expect(takeWork).toHaveBeenCalledTimes(1);
  await pass(SECOND);

  expect(takeWork).toHaveBeenCalledTimes(2);
  expect(done).toEqual([["first", 91 * SECOND]]);
});

it("hears of work that is due sooner, in any server", async () => {
  const list = new List();
  const [one, two] = [start(list, finish(list)), start(list, finish(list))];
  await pass(10 * SECOND);

  list.add("later", 20 * SECOND);
  list.add("now", 0);
  await pass(SECOND);
  expect([...one, ...two]).toEqual([["now", 11 * SECOND]]);

  await pass(19 * SECOND);
  expect([...one, ...two]).toEqual([["now", 11 * SECOND], ["later", 30 * SECOND]]);
});

it("doesn't lose the work that is added while it looks", async () => {
  const list = new List();
  const { takeWork } = list;
  // The answer is from before, and arrives after the news.
  vi.spyOn(list, "takeWork").mockImplementationOnce(async (...times) => {
    const taken = await takeWork(...times);
    list.add("meanwhile", 0);
    return taken;
  });
  const done = start(list, finish(list));

  await pass(2 * SECOND);

  expect(done).toEqual([["meanwhile", 2 * SECOND]]);
});

it("takes the work of a server that dies when its time is over", async () => {
  const list = new List();
  start(list, () => new Promise(() => undefined));
  await pass(500);
  const alive = start(list, finish(list));
  list.add("lost", 0);

  await pass(500 + LEASE);
  expect(alive).toEqual([]);
  await pass(SECOND);

  expect(alive).toEqual([["lost", SECOND + LEASE + 500]]);
});

it("looks at once when it may have missed something", async () => {
  const list = new List();
  const done = start(list, finish(list));
  await pass(MINUTE);
  // Nobody hears this one.
  list.work.set("end:missed", Date.now());
  await pass(MINUTE);
  expect(done).toEqual([]);

  list.tell(0);
  await pass(SECOND);

  expect(done).toEqual([["missed", 2 * MINUTE + SECOND]]);
});

it("looks again each second while the store fails", async () => {
  const list = new List();
  const takeWork = vi.spyOn(list, "takeWork").mockRejectedValue(new Error("no"));
  const done = start(list, finish(list));
  await pass(10 * SECOND);
  expect(takeWork).toHaveBeenCalledTimes(10);
  list.work.set("end:late", 5 * SECOND);

  takeWork.mockRestore();
  await pass(SECOND);

  expect(done).toEqual([["late", 11 * SECOND]]);
});
