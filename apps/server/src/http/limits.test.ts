import { expect, it } from "vitest";
import { createFits, createFitsInbox, networksOf } from "./limits";
import { newLimits } from "./testing";

const KEY = Buffer.alloc(32, "k");

it.each([
  ["203.0.113.9", ["203.0.113.9"]],
  ["::ffff:203.0.113.9", ["203.0.113.9"]],
  ["::FFFF:cb00:7109", ["203.0.113.9"]],
  ["0:0:0:0:0:ffff:1.2.3.4", ["1.2.3.4"]],
  ["2001:db8:1:2:3:4:5:6", ["2001:db8:1:2", "2001:db8:1"]],
  ["2001:0DB8:0001:0002::", ["2001:db8:1:2", "2001:db8:1"]],
  ["2001:db8::9", ["2001:db8:0:0", "2001:db8:0"]],
  ["2001:db8::1:2:3:4:5", ["2001:db8:0:1", "2001:db8:0"]],
  ["::1", ["0:0:0:0", "0:0:0"]],
  ["fe80::1%eth0", ["fe80:0:0:0", "fe80:0:0"]],
  ["unknown", ["unknown"]],
])("the networks of %s are %j, and the wide one fits 5 times more", (address, networks) => {
  expect(networksOf(address)).toEqual(networks.map((network, index) => ({ network, times: index === 0 ? 1 : 5 })));
});

const ENTER = { name: "enter", person: 100, network: 3 };
const JOIN = { name: "join", person: 100, network: 2 };

it("a home with many networks of 64 bits has 5 times the limit of one, and another home has its own", async () => {
  const fits = createFits(newLimits().limits, KEY);
  const enterFrom = (network: number, home = 1) => fits(undefined, `2001:db8:${home}:${network}::1`, ENTER);

  const answers = [];
  for (let network = 0; network < 20; network++) answers.push(await enterFrom(network));

  expect(answers.filter(Boolean)).toHaveLength(15);
  expect(answers.indexOf(false)).toBe(15);
  expect(await enterFrom(1, 2)).toBe(true);
  // As a person with IPv4, whose network counts once.
  for (const expected of [true, true, true, false]) expect(await fits(undefined, "::ffff:203.0.113.9", ENTER)).toBe(expected);
  expect(await fits(undefined, "203.0.113.9", ENTER)).toBe(false);
});

it("who is refused by one limit counts in none, not even in the ones that had room", async () => {
  const { counts, limits } = newLimits();
  const fits = createFits(limits, KEY);
  const join = () => fits("ana", "2001:db8:1:2::1", ENTER, JOIN);
  expect([await join(), await join()]).toEqual([true, true]);
  const before = [...counts];

  expect(await join()).toBe(false);

  // For each limit: the person, their 64 bits and their 48 bits.
  expect(before.map(([, count]) => count)).toEqual([2, 2, 2, 2, 2, 2]);
  expect([...counts]).toEqual(before);
});

it("the inbox of an email is the same in capital letters and with something after a +", async () => {
  const { counts, limits } = newLimits();
  const fitsInbox = createFitsInbox(limits, KEY);

  const answers = [];
  for (const email of ["ana@example.com", "ANA+1@example.com", "ana+2+3@Example.com", "ana+4@example.com"]) {
    answers.push(await fitsInbox(email));
  }

  expect(answers).toEqual([true, true, true, false]);
  expect(await fitsInbox("ana@example.org")).toBe(true);
  expect(await fitsInbox("anab@example.com")).toBe(true);
  expect([...counts.values()]).toEqual([3, 1, 1]);
});
