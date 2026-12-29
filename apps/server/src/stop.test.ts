import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStop } from "./stop";

const never = () => new Promise<void>(() => undefined);

describe("createStop", () => {
  const exit = vi.fn<(code: number) => void>();
  const log = { info: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it("closes the parts in order, each after the previous one, and exits with 0", async () => {
    const steps: string[] = [];
    let finishRequests = () => {};
    const requests = () => {
      steps.push("requests");
      return new Promise<void>((resolve) => (finishRequests = resolve));
    };
    const redis = () => {
      steps.push("redis");
      return Promise.resolve();
    };

    createStop([requests, redis], log, exit)();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(steps).toEqual(["requests"]);
    expect(exit).not.toHaveBeenCalled();

    finishRequests();
    await vi.advanceTimersByTimeAsync(0);
    expect(steps).toEqual(["requests", "redis"]);
    expect(exit.mock.calls).toEqual([[0]]);
  });

  it("exits with 1 after 10 seconds if something doesn't close", async () => {
    createStop([never], log, exit)();

    await vi.advanceTimersByTimeAsync(9_999);
    expect(exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(exit.mock.calls).toEqual([[1]]);
    expect(log.error).toHaveBeenCalledOnce();
  });

  it("exits with 1 if something fails while closing", async () => {
    createStop([() => Promise.reject(new Error("secret"))], log, exit)();

    await vi.advanceTimersByTimeAsync(0);
    expect(exit.mock.calls).toEqual([[1]]);
    expect(log.error).toHaveBeenCalledOnce();
  });

  it("stops only once, because npm repeats the Ctrl+C of the terminal", async () => {
    const close = vi.fn(() => Promise.resolve());
    const stop = createStop([close], log, exit);

    stop();
    stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(close).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledOnce();
  });
});
