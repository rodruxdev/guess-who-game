import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAmbient, type Ambient } from "./ambient";
import { inChunks } from "../paint/paint";

describe("ambient drawings", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const start = (draw = true) => {
    const onTick = vi.fn<(tick: number) => void>();
    const ambient = createAmbient(onTick);
    /* a scene that draws every frame it is asked for */
    if (draw) onTick.mockImplementation(() => ambient.drawn());
    return { ambient, onTick };
  };

  it("changes 8 to 12 times a second", () => {
    const { ambient, onTick } = start();
    ambient.setActive(true);
    vi.advanceTimersByTime(1000);
    expect(onTick.mock.calls.length).toBeGreaterThanOrEqual(8);
    expect(onTick.mock.calls.length).toBeLessThanOrEqual(12);
    expect(onTick.mock.calls.map(([tick]) => tick)).toEqual(onTick.mock.calls.map((_, i) => i + 1));
  });

  it("never asks for a new drawing before the last one is on the screen", () => {
    const { ambient, onTick } = start(false);
    ambient.setActive(true);
    vi.advanceTimersByTime(1000);
    expect(onTick).toHaveBeenCalledOnce();
    ambient.drawn();
    vi.advanceTimersByTime(200);
    expect(onTick).toHaveBeenCalledTimes(2);
  });

  it("does not speed up when other things redraw the scene", () => {
    const { ambient, onTick } = start();
    ambient.setActive(true);
    for (let i = 0; i < 60; i++) {
      vi.advanceTimersByTime(16);
      ambient.drawn();
    }
    expect(onTick.mock.calls.length).toBeLessThanOrEqual(12);
  });

  it("stops completely, and goes on where it was", () => {
    const { ambient, onTick } = start();
    ambient.setActive(true);
    vi.advanceTimersByTime(300);
    const before = onTick.mock.calls.length;
    ambient.setActive(false);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(onTick).toHaveBeenCalledTimes(before);
    ambient.setActive(true);
    vi.advanceTimersByTime(150);
    expect(onTick).toHaveBeenLastCalledWith(before + 1);
  });

  it("knows when the device is too slow for it", () => {
    const { ambient, onTick } = start(false);
    ambient.setActive(true);
    for (let i = 0; i < 12; i++) {
      vi.advanceTimersByTime(300);
      ambient.drawn();
    }
    expect(onTick).toHaveBeenCalled();
    expect(ambient.isSlow()).toBe(true);
    const quick = start();
    quick.ambient.setActive(true);
    vi.advanceTimersByTime(3000);
    expect(quick.ambient.isSlow()).toBe(false);
  });
});

describe("the first drawings", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("show whether a device keeps up, before a game is under way", () => {
    const slow = createAmbient(() => undefined);
    slow.setActive(true);
    vi.advanceTimersByTime(100);
    let seen = 0;
    while (!slow.isSlow() && seen++ < 20) {
      vi.advanceTimersByTime(600);
      slow.drawn();
    }
    expect(slow.isSlow()).toBe(true);
    expect(slow.isNew()).toBe(true);

    const quick: Ambient = createAmbient(() => quick.drawn());
    quick.setActive(true);
    vi.advanceTimersByTime(3000);
    expect(quick.isNew()).toBe(false);
    /* coming back to the tab is not a new start */
    quick.setActive(false);
    quick.setActive(true);
    expect(quick.isNew()).toBe(false);
  });
});

describe("painting in chunks", () => {
  it("runs jobs in order and gives way between the steps of a long one", async () => {
    const seen: string[] = [];
    const clock = vi.spyOn(performance, "now");
    let time = 0;
    clock.mockImplementation(() => time);
    const work = inChunks(
      [
        () => void seen.push("first"),
        function* () {
          for (const step of ["a", "b", "c"]) {
            seen.push(step);
            time += 20;
            yield;
          }
        },
        () => void seen.push("last"),
      ],
      new AbortController().signal,
    );
    /* the first long step ends the turn */
    expect(seen).toEqual(["first", "a"]);
    await work;
    expect(seen).toEqual(["first", "a", "b", "c", "last"]);
    clock.mockRestore();
  });

  it("stops in the middle of a painting when it is cancelled", async () => {
    const abort = new AbortController();
    const seen: number[] = [];
    await inChunks(
      [
        function* () {
          for (let i = 0; i < 5; i++) {
            seen.push(i);
            if (i === 1) abort.abort();
            yield;
          }
        },
        () => void seen.push(99),
      ],
      abort.signal,
    );
    expect(seen).toEqual([0, 1]);
  });
});
