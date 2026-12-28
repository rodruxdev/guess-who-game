import { describe, expect, it } from "vitest";
import { enlargedCard, MAX_ENLARGE, moveFocus } from "./interaction";
import { fall, IMPACT, valueAt } from "./motion";

const clickable = new Set([0, 1, 2]);
const down = (...positions: number[]) => (position: number) => positions.includes(position);

describe("enlarged card", () => {
  it("is the card under the pointer", () => {
    expect(enlargedCard({ hovered: 1, focused: null, clickable, isDown: down() })).toBe(1);
  });

  it("is never a lowered card, and changes as soon as the card does", () => {
    const input = { hovered: 1, focused: null, clickable };
    expect(enlargedCard({ ...input, isDown: down(1) })).toBeNull();
    expect(enlargedCard({ ...input, isDown: down() })).toBe(1);
  });

  it("does not fall back to the focused card while the pointer rests on a lowered one", () => {
    expect(enlargedCard({ hovered: 1, focused: 2, clickable, isDown: down(1) })).toBeNull();
  });

  it("follows keyboard focus without a pointer", () => {
    expect(enlargedCard({ hovered: null, focused: 2, clickable, isDown: down() })).toBe(2);
    expect(enlargedCard({ hovered: null, focused: 2, clickable, isDown: down(2) })).toBeNull();
  });

  it("ignores cards that cannot be used", () => {
    expect(enlargedCard({ hovered: 9, focused: null, clickable, isDown: down() })).toBeNull();
  });

  it("stays within the agreed size", () => {
    expect(MAX_ENLARGE).toBeLessThanOrEqual(1.18);
  });
});

describe("arrow keys", () => {
  it.each([
    [7, "ArrowLeft", 6],
    [6, "ArrowLeft", null],
    [5, "ArrowRight", null],
    [0, "ArrowDown", 6],
    [20, "ArrowDown", null],
    [3, "ArrowUp", null],
    [9, "ArrowUp", 3],
    [9, "Home", 0],
    [9, "End", 23],
    [9, "Tab", null],
  ])("from %i with %s", (position, key, expected) => {
    expect(moveFocus(position, key, 6, 24)).toBe(expected);
  });
});

describe("fall", () => {
  it("starts up, touches the board at impact, bounces a little and ends down", () => {
    expect(fall(0)).toBe(0);
    expect(fall(IMPACT)).toBeCloseTo(1);
    expect(fall(0.8)).toBeLessThan(1);
    expect(fall(0.8)).toBeGreaterThan(0.9);
    expect(fall(1)).toBeCloseTo(1);
  });

  it("waits for its start and stops at its end", () => {
    const tween = { from: 2, to: 4, start: 100, duration: 50, ease: (u: number) => u };
    expect(valueAt(tween, 0)).toBe(2);
    expect(valueAt(tween, 125)).toBe(3);
    expect(valueAt(tween, 900)).toBe(4);
  });
});
