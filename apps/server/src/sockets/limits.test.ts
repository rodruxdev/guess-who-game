import type { Reply } from "@whox-that/core/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newRooms } from "../rooms/testing";
import { createPersonRates, createRate, type Rate } from "./rate";
import { connect, newPerson, newServer, NOT_WATCHING, OK, refused } from "./testing";

const TOO_MANY = refused("too_many_messages");
const ASK = { action: { type: "ask", text: "Is it bald?" } };

const take = (rate: Rate, times: number) => Array.from({ length: times }, rate);

afterEach(() => {
  vi.useRealTimers();
});

describe("a rate", () => {
  it("has room again when the first ones are old, and doesn't count the refused ones", () => {
    let time = 0;
    const rate = createRate(2, 100, () => time);
    expect(rate()).toBe(true);
    time = 60;
    expect(take(rate, 3)).toEqual([true, false, false]);

    time = 99;
    expect(rate()).toBe(false);
    time = 100;
    expect(take(rate, 2)).toEqual([true, false]);
    time = 160;
    expect(take(rate, 2)).toEqual([true, false]);
  });
});

describe("the limits of a person", () => {
  it("are their own, and stay for 30 seconds after the last connection", () => {
    vi.useFakeTimers();
    // Its clock doesn't move, so only a forgotten person can guess again.
    const people = createPersonRates(() => 0);
    const first = people.enter("ana");
    expect(take(first.guess, 4)).toEqual([true, true, true, false]);
    expect(take(first.text, 11).indexOf(false)).toBe(10);
    expect(people.enter("ben").guess()).toBe(true);

    // The new page comes before the old one goes.
    expect(people.enter("ana").guess()).toBe(false);
    people.leave("ana");
    vi.advanceTimersByTime(60_000);
    expect(first.guess()).toBe(false);
    people.leave("ana");
    vi.advanceTimersByTime(29_000);
    expect(people.enter("ana").guess()).toBe(false);
    vi.advanceTimersByTime(60_000);
    people.leave("ana");
    vi.advanceTimersByTime(29_000);
    expect(people.enter("ana").guess()).toBe(false);

    people.leave("ana");
    vi.advanceTimersByTime(30_000);
    expect(people.enter("ana").guess()).toBe(true);
  });
});

describe("the server refuses", () => {
  it("the 11th text of a person in 10 seconds, also in another connection, and nothing else", async () => {
    let time = 0;
    const server = await newServer({ now: () => time });
    const [ana, ben] = [newPerson(), newPerson()];
    const first = await connect(server, ana);
    const other = await connect(server, ben);
    for (let times = 0; times < 10; times++) expect(await first.send("act", ASK)).toEqual(NOT_WATCHING);

    expect(await first.send("act", ASK)).toEqual(TOO_MANY);
    const second = await connect(server, ana);
    expect(await second.send("act", ASK)).toEqual(TOO_MANY);
    expect(await second.send("act", { action: { type: "requestBetter" } })).toEqual(NOT_WATCHING);
    expect(await other.send("act", ASK)).toEqual(NOT_WATCHING);

    time = 10_000;
    expect(await second.send("act", ASK)).toEqual(NOT_WATCHING);
  });

  it("the message 201 of a connection in 10 seconds, whatever it is", async () => {
    let time = 0;
    const server = await newServer({ now: () => time });
    const { send } = await connect(server, newPerson());
    const invalid = refused("invalid_request");
    for (let times = 0; times < 4; times++) {
      const replies = await Promise.all(Array.from({ length: 50 }, (_, index) => send(index % 2 === 0 ? "leave" : "dance")));
      expect(replies).toEqual(replies.map((_, index) => (index % 2 === 0 ? NOT_WATCHING : invalid)));
    }

    expect(await send("leave")).toEqual(TOO_MANY);
    expect(await send("dance")).toEqual(TOO_MANY);

    time = 10_000;
    expect(await send("leave")).toEqual(NOT_WATCHING);
  });

  it("more than 50 messages that wait, without stopping the others, and then answers in order", async () => {
    let answer: (reply: Reply) => void = () => {};
    const { rooms } = newRooms();
    const act = vi.spyOn(rooms, "act").mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const server = await newServer({ rooms });
    const [ana, ben] = [newPerson(), newPerson()];
    const roomCode = await rooms.create(ana.id, { language: "en", timerMinutes: null, callMode: false, nickname: null });
    const [anas, bens] = [await connect(server, ana), await connect(server, ben)];
    expect(await anas.send("watch", { roomCode })).toEqual(OK);

    const answered: number[] = [];
    const messages = Array.from({ length: 53 }, async (_, index) => {
      const reply = await (index === 0 ? anas.send("act", ASK) : anas.send("start"));
      answered.push(index);
      return reply;
    });

    expect(await Promise.all(messages.slice(50))).toEqual([TOO_MANY, TOO_MANY, TOO_MANY]);
    expect(await bens.send("leave")).toEqual(NOT_WATCHING);
    expect(act).toHaveBeenCalledOnce();
    expect(answered).toEqual([50, 51, 52]);
    answer({ ok: false, error: { code: "not_available" } });
    // There is no game yet, so nobody can start it.
    expect(new Set((await Promise.all(messages.slice(0, 50))).map((reply) => JSON.stringify(reply)))).toEqual(
      new Set([JSON.stringify(refused("not_available"))]),
    );
    expect(answered.slice(3)).toEqual(Array.from({ length: 50 }, (_, index) => index));
    expect(await anas.send("start")).toEqual(refused("not_available"));
  });
});
