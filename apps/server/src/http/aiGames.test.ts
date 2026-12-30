import { expect, it } from "vitest";
import { personOfAccount } from "../records";
import { createAiGames } from "./aiGames";
import { newLimits } from "./testing";

const HOME = "203.0.113.1";
const WORK = "198.51.100.7";
const ANA = { id: personOfAccount("ana"), account: { id: "ana", name: "Ana" } };
const guest = (id: string) => ({ id, account: null });

/** At the last second of a day in UTC. */
function start() {
  const clock = { time: Date.UTC(2001, 0, 1, 23, 59, 59) };
  const { counts, limits } = newLimits();
  const aiGames = createAiGames({ limits, networksKey: Buffer.alloc(32, "k"), now: () => clock.time });
  return { clock, counts, limits, aiGames };
}

it("gives an account 3 games each day, wherever they are", async () => {
  const { clock, aiGames } = start();
  for (const [left, address] of [[3, HOME], [2, WORK], [1, HOME]] as const) {
    expect(await aiGames.left(ANA, address)).toBe(left);
    expect(await aiGames.take(ANA, address)).toEqual(["ai:day:2001-01-01:account:ana"]);
  }

  expect(await aiGames.take(ANA, HOME)).toBeNull();
  expect(await aiGames.left(ANA, HOME)).toBe(0);

  clock.time += 1_000;
  expect(await aiGames.left(ANA, HOME)).toBe(3);
  expect(await aiGames.take(ANA, HOME)).toEqual(["ai:day:2001-01-02:account:ana"]);
});

it("gives a guest only one, also on the next day and in another network", async () => {
  const { clock, aiGames } = start();
  expect(await aiGames.left(guest("eve"), HOME)).toBe(1);
  expect(await aiGames.take(guest("eve"), HOME)).toHaveLength(2);

  for (const address of [HOME, WORK]) {
    expect(await aiGames.take(guest("eve"), address)).toBeNull();
    expect(await aiGames.left(guest("eve"), address)).toBe(0);
    clock.time += 1_000;
  }

  // Somebody new, or another guest.
  expect(await aiGames.left(null, HOME)).toBe(1);
  expect(await aiGames.left(guest("bob"), HOME)).toBe(1);
});

it("gives the guests of a network 5 each day, and who is refused still has theirs", async () => {
  const { clock, counts, aiGames } = start();
  for (const id of ["one", "two", "three", "four", "five"]) expect(await aiGames.take(guest(id), HOME)).not.toBeNull();
  const before = [...counts];

  expect(await aiGames.take(guest("six"), HOME)).toBeNull();

  expect([...counts]).toEqual(before);
  for (const person of [guest("six"), null]) expect(await aiGames.left(person, HOME)).toBe(0);
  expect(await aiGames.left(guest("six"), WORK)).toBe(1);
  expect(await aiGames.left(ANA, HOME)).toBe(3);
  clock.time += 1_000;
  expect(await aiGames.take(guest("six"), HOME)).toHaveLength(2);
});

it("only names the network by its hash", async () => {
  const { aiGames } = start();

  const [trial, ofNetwork] = (await aiGames.take(guest("eve"), HOME))!;

  expect(trial).toBe("ai:trial:eve");
  expect(ofNetwork).toMatch(/^ai:trials:2001-01-01:[\w-]{43}$/);
});

it("gives a game back to the day when it was counted", async () => {
  const { clock, counts, limits, aiGames } = start();
  const yesterday = (await aiGames.take(ANA, HOME))!;
  clock.time += 1_000;
  await aiGames.take(ANA, HOME);

  await limits.giveBack(yesterday);

  expect([...counts]).toEqual([
    ["ai:day:2001-01-01:account:ana", 0],
    ["ai:day:2001-01-02:account:ana", 1],
  ]);
});
