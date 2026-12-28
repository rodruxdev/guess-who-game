import { afterEach, describe, expect, it, vi } from "vitest";
import { coverCrop, fitName } from "./faceLayout";
import { createLoadQueue } from "./loadQueue";

afterEach(() => {
  vi.useRealTimers();
});

function setup(limit = 2, timeoutMs = 1000) {
  const open = new Map<string, { done: (value: string) => void; fail: (error: Error) => void }>();
  const started: string[] = [];
  const queue = createLoadQueue<string>({
    limit,
    timeoutMs,
    load: (url) => {
      started.push(url);
      return new Promise((done, fail) => open.set(url, { done, fail }));
    },
  });
  return { queue, open, started };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("load queue", () => {
  it("starts a few loads and continues in order", async () => {
    const { queue, open, started } = setup();
    const signal = new AbortController().signal;
    const loads = ["a", "b", "c", "d"].map((url) => queue.add(url, signal));
    expect(started).toEqual(["a", "b"]);
    open.get("b")?.done("B");
    await expect(loads[1]).resolves.toBe("B");
    await settled();
    expect(started).toEqual(["a", "b", "c"]);
  });

  it("continues after a failed load", async () => {
    const { queue, open, started } = setup(1);
    const signal = new AbortController().signal;
    const first = queue.add("a", signal);
    void queue.add("b", signal);
    open.get("a")?.fail(new Error("404"));
    await expect(first).rejects.toThrow("404");
    await settled();
    expect(started).toEqual(["a", "b"]);
  });

  it("never starts a load that was cancelled while it waited", async () => {
    const { queue, open, started } = setup(1);
    const abort = new AbortController();
    void queue.add("a", new AbortController().signal);
    const second = queue.add("b", abort.signal);
    void queue.add("c", new AbortController().signal);
    abort.abort();
    await expect(second).rejects.toMatchObject({ name: "AbortError" });
    open.get("a")?.done("A");
    await settled();
    expect(started).toEqual(["a", "c"]);
  });

  it("frees its place when a running load is cancelled", async () => {
    const { queue, started } = setup(1);
    const abort = new AbortController();
    const first = queue.add("a", abort.signal);
    void queue.add("b", new AbortController().signal);
    abort.abort();
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    await settled();
    expect(started).toEqual(["a", "b"]);
  });

  it("gives up on a load that never answers", async () => {
    vi.useFakeTimers();
    const { queue, started } = setup(1, 1000);
    const first = queue.add("a", new AbortController().signal);
    const result = expect(first).rejects.toMatchObject({ name: "AbortError" });
    void queue.add("b", new AbortController().signal);
    await vi.advanceTimersByTimeAsync(1001);
    await result;
    expect(started).toEqual(["a", "b"]);
  });
});

describe("picture crop", () => {
  const window = { width: 200, height: 200 };
  it("cuts the sides of a wide picture evenly", () => {
    expect(coverCrop({ width: 400, height: 100 }, window)).toEqual({
      x: 150,
      y: 0,
      width: 100,
      height: 100,
    });
  });
  it("keeps more of the top of a tall picture", () => {
    const crop = coverCrop({ width: 100, height: 300 }, window);
    expect(crop).toMatchObject({ x: 0, width: 100, height: 100 });
    expect(crop.y).toBeCloseTo(30);
  });
});

describe("name fitting", () => {
  const options = { width: 100, height: 60, maxSize: 30, leading: 1, measure: (t: string) => t.length * 0.5 };
  it("keeps a short name on one line", () => {
    expect(fitName("Pim", { ...options, maxLines: 2 })).toEqual({ lines: ["Pim"], size: 30 });
  });
  it("breaks a long name where it can be largest", () => {
    const { lines, size } = fitName("Casimir the Baker", { ...options, maxLines: 2 });
    expect(lines).toHaveLength(2);
    expect(size).toBeGreaterThan(fitName("Casimir the Baker", { ...options, maxLines: 1 }).size);
  });
  it("never uses more lines than allowed", () => {
    expect(fitName("a b c d e f", { ...options, maxLines: 2 }).lines.length).toBeLessThan(3);
  });
});
