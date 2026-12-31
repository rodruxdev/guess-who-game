import type { GameMessage } from "@whox-that/core/protocol";
import { CAST } from "@whox-that/core/rival/testing";
import { expect, it } from "vitest";
import type { RoomMessages } from "./messages";
import { act, ANA, BEN, choose, expectNoLeak, gameSeen, inTurn, newRooms, nextAction, OK, playing, seen, twoFriends } from "./testing";

/** Ana and Ben play until the end, with every message that the server sends to each one since Ben joined. */
async function wholeGame() {
  const { rooms } = newRooms();
  const code = await twoFriends(rooms);
  const received: RoomMessages[] = [];
  async function look() {
    const both = { [ANA]: await seen(rooms, ANA, code), [BEN]: await seen(rooms, BEN, code) };
    received.push(both[ANA], both[BEN]);
    return both;
  }
  await look();
  await choose(rooms, code);
  await look();
  expect(await rooms.start(ANA, code)).toEqual(OK);
  for (let step = 0; step < 1_000; step++) {
    const both = await look();
    const view = both[ANA].game!.view;
    if (view.phase === "ended") return received;
    await expectNoLeak(rooms, code);
    const person = view.toAct === "player" ? ANA : BEN;
    await act(rooms, person, code, nextAction(both[person].game!));
  }
  throw new Error("The game never ended");
}

/** All the texts inside a value, without the names of its fields. */
const textsIn = (value: unknown): string[] =>
  typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(textsIn) : [];

it("two friends can play a whole game without writing", async () => {
  const [ana, ben] = (await wholeGame()).slice(-2).map(({ game }) => game!) as [GameMessage, GameMessage];

  expect(ana.view.result?.reason).toBe("correct_guess");
  expect(ben.view.result).toEqual({ ...ana.view.result, winner: ana.view.result?.winner === "player" ? "rival" : "player" });
  const answers = ana.view.history.flatMap((entry) => (entry.type === "ready" ? [entry.answer] : []));
  expect(new Set(answers)).toEqual(new Set(["yes", "no", "dontKnow"]));
  expect(ana.messages.filter(({ role }) => role !== "system")).toHaveLength(answers.length * 2);
  expect(ana.summary?.history).toEqual(ana.view.history);
});

it("the only texts of such a game are ours: codes, and the names of the characters", async () => {
  const received = await wholeGame();

  expect(received.at(-1)?.game?.messages.length).toBeGreaterThan(10);
  for (const { room, game } of received) {
    // The only two places of the protocol for what somebody writes.
    expect(game!.messages.filter((message) => "text" in message)).toEqual([]);
    expect(game!.view.history.filter(({ type }) => type === "question")).toEqual([]);
    // Everything else is a code, and a code has no spaces.
    const names = CAST.map(({ name }) => name);
    const texts = textsIn({ room, game }).filter((text) => !names.includes(text));
    expect(texts.filter((text) => !/^[\w:+.-]+$/.test(text))).toEqual([]);
  }
});

it("each one receives the codes from their side", async () => {
  const { rooms } = newRooms();
  const code = await playing(rooms);
  const [asker, other] = await inTurn(rooms, code);

  await act(rooms, asker, code, { type: "askReady", question: "hairColor:brown" });
  await act(rooms, other, code, { type: "answerReady", answer: "no" });

  for (const [person, side, friend] of [[asker, "player", "rival"], [other, "rival", "player"]] as const) {
    const { messages, view } = await gameSeen(rooms, person, code);
    expect(messages.slice(1)).toEqual([
      { id: "m2", role: side, key: "chat.question", params: { question: "hairColor:brown" } },
      { id: "m3", role: friend, key: "chat.no", params: {} },
    ]);
    expect(view.history).toEqual([
      { type: "ready", id: 1, turnNumber: 1, side, question: "hairColor:brown", answer: "no" },
    ]);
  }
});
