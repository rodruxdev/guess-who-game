import { describe, expect, it } from "vitest";
import { createReserves } from "./reserves";
import { MemoryBudget, newParts } from "./testing";

/** A dollar for new games, and two for all the calls. */
const LIMITS = { newGames: 1_000_000, calls: 2_000_000 };
const ALMOST = "The AI money of today is almost gone";
const SPENT = "The AI money of today is spent: no new games with the AI until tomorrow";
const REFUSED = "The AI couldn't play: this try would go over the second limit of today";
const warning = (message: string, spentUsd: number, limitUsd: number, percent: number) => ({
  level: "warn",
  spentUsd,
  limitUsd,
  percent,
  message,
});

/** A server, with what it logs. */
function start(budget = new MemoryBudget(), limits = LIMITS) {
  const { logs, parts } = newParts();
  return { budget, logs, reserve: createReserves(budget, limits, parts.log) };
}

describe("the warnings about the money of the AI", () => {
  it.each([
    ["under 80%", 0, 799_999, []],
    ["to 80%", 799_999, 800_000, [warning(ALMOST, 0.8, 1, 80)]],
    ["between 80% and the budget", 800_000, 999_999, []],
    ["to the budget", 999_999, 1_000_000, [warning(SPENT, 1, 1, 100)]],
    ["over the budget", 1_000_000, 2_000_000, []],
    ["from the start to over the budget", 0, 1_234_567, [warning(ALMOST, 1.234567, 1, 123), warning(SPENT, 1.234567, 1, 123)]],
  ])("are only for the reserve that crosses a line: %s", async (_what, before, after, expected) => {
    const { reserve, logs } = start(new MemoryBudget(before));

    expect(await reserve(after - before)).not.toBeNull();

    expect(logs).toEqual(expected);
  });

  it("are written by one server, and again if the total went down and crosses the line again", async () => {
    const one = start(new MemoryBudget(700_000));
    const other = start(one.budget);

    const reserves = await Promise.all([one, other, one, other].map(({ reserve }) => reserve(50_000)));
    expect([...one.logs, ...other.logs]).toEqual([warning(ALMOST, 0.8, 1, 80)]);
    await Promise.all(reserves.map((reserve) => reserve!.settle(10_000)));
    expect(one.budget.total).toBe(740_000);
    await other.reserve(60_000);

    expect([...one.logs, ...other.logs]).toEqual([warning(ALMOST, 0.8, 1, 80), warning(ALMOST, 0.8, 1, 80)]);
  });

  it("say once that the second limit refuses the tries, until one fits again", async () => {
    const { budget, reserve, logs } = start(new MemoryBudget(1_900_000));

    for (let tries = 0; tries < 3; tries++) expect(await reserve(100_001)).toBeNull();
    expect(logs).toEqual([warning(REFUSED, 1.9, 2, 95)]);
    expect(budget.total).toBe(1_900_000);

    expect(await reserve(100_000)).not.toBeNull();
    expect(logs).toHaveLength(1);
    expect(await reserve(1)).toBeNull();
    expect(logs.slice(1)).toEqual([warning(REFUSED, 2, 2, 100)]);
  });

  it("don't exist without money for the AI", async () => {
    const { reserve, logs } = start(new MemoryBudget(), { newGames: 0, calls: 0 });

    expect(await reserve(1)).toBeNull();

    expect(logs).toEqual([]);
  });
});
