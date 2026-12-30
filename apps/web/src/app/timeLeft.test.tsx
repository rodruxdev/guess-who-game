import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clockText, ServerNow, useSecondsLeft } from "./timeLeft";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Between the clock of the server and `performance.now()`. */
let gap = 0;
const serverNow = () => performance.now() + gap;
const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms));

function show(until: number | null) {
  const [outside, inside] = [vi.fn(), vi.fn()];
  function Countdown() {
    inside();
    const seconds = useSecondsLeft(until);
    return <p>{seconds === null ? "none" : clockText(seconds)}</p>;
  }
  function Page() {
    outside();
    return (
      <ServerNow value={serverNow}>
        <Countdown />
      </ServerNow>
    );
  }
  return { ...render(<Page />), outside, inside };
}

it("counts the seconds of the server, draws only itself, and stops at zero", () => {
  gap = 1_000_000 - performance.now();
  vi.setSystemTime(0);
  const { inside, outside } = show(1_091_400);
  expect(screen.getByText("1:32")).toBeVisible();
  wait(399);
  expect(screen.getByText("1:32")).toBeVisible();
  wait(1);
  expect(screen.getByText("1:31")).toBeVisible();
  expect(vi.getTimerCount()).toBe(1);
  wait(90_000);
  expect(screen.getByText("0:01")).toBeVisible();
  const drawn = inside.mock.calls.length;
  wait(60_000);
  expect(screen.getByText("0:00")).toBeVisible();
  expect(inside.mock.calls.length).toBe(drawn + 1);
  expect(outside).toHaveBeenCalledTimes(1);
});

it("goes on if a message moves the clock back at the last moment", () => {
  gap = -performance.now();
  show(1_000);
  wait(1_000);
  expect(screen.getByText("0:00")).toBeVisible();
  gap -= 1_500;
  wait(1_000);
  expect(screen.getByText("0:01")).toBeVisible();
  wait(1_000);
  expect(screen.getByText("0:00")).toBeVisible();
});

it("has no timer without a moment, or when it is no longer there", () => {
  const { unmount } = show(null);
  expect(screen.getByText("none")).toBeVisible();
  expect(vi.getTimerCount()).toBe(0);
  unmount();
  show(performance.now() + 60_000).unmount();
  expect(vi.getTimerCount()).toBe(0);
});
