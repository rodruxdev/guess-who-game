import type { PlayerAction } from "@whox-that/core/game";
import { describe, expect, it, vi } from "vitest";
import type { Report } from "../records";
import {
  act,
  contentOf,
  gameSeen,
  inTurn,
  MemoryRoomStore,
  newRooms,
  OK,
  type Person,
  playing,
  refused,
} from "./testing";

const WARNING = refused("may_be_offensive");
const RUDE: PlayerAction = { type: "ask", text: "Is it a rude word?" };

/** Rooms where OpenAI finds offensive what has "rude", with all that it was asked. */
function start() {
  const store = new MemoryRoomStore();
  const mayBeOffensive = vi.fn((text: string) => Promise.resolve(text.includes("rude")));
  return { store, mayBeOffensive, ...newRooms({ store, mayBeOffensive }) };
}

/** A room where two people play, first the one who has the turn, and what they see. */
async function twoPlaying() {
  const parts = start();
  const code = await playing(parts.rooms);
  const [asker, other] = await inTurn(parts.rooms, code);
  const seenBy = (person: Person) => gameSeen(parts.rooms, person, code);
  return { ...parts, code, asker, other, seenBy };
}

describe("a text that may be offensive", () => {
  it("isn't delivered at first, and changes nothing", async () => {
    const { rooms, store, code, asker, other, seenBy } = await twoPlaying();
    const before = await store.load(code);

    expect(await rooms.act(asker, code, RUDE)).toEqual(WARNING);

    expect(await store.load(code)).toEqual(before);
    // The person can write another one.
    await act(rooms, asker, code, { type: "ask", text: "Is it bald?" });
    expect((await seenBy(other)).messages.at(-1)).toMatchObject({ text: "Is it bald?", status: "sent" });
  });

  it("is delivered with a mark for both if the person sends it anyway, also the first time", async () => {
    const { rooms, code, asker, other, seenBy } = await twoPlaying();

    expect(await rooms.act(asker, code, RUDE, true)).toEqual(OK);
    expect(await rooms.act(other, code, { type: "answer", text: "How rude!" }, true)).toEqual(OK);

    const marked = { status: "may_be_offensive" };
    for (const [person, first, second] of [[asker, "player", "rival"], [other, "rival", "player"]] as const) {
      expect((await seenBy(person)).messages.slice(-2)).toMatchObject([
        { ...marked, role: first, text: "Is it a rude word?" },
        { ...marked, role: second, text: "How rude!" },
      ]);
    }
  });

  it("goes in a report as any other", async () => {
    const { rooms, store, code, asker, other } = await twoPlaying();
    expect(await rooms.act(asker, code, RUDE, true)).toEqual(OK);

    expect(await rooms.report(other, code, "offensive")).toEqual(OK);

    const report = store.outbox.find((entry): entry is Report => entry.type === "report")!;
    expect(contentOf(report)).toMatchObject({ messages: ["Is it a rude word?"] });
  });

  it("has no mark if it isn't one, whatever the browser says", async () => {
    const { rooms, code, asker, other, seenBy } = await twoPlaying();

    expect(await rooms.act(asker, code, { type: "ask", text: "Is it bald?" }, true)).toEqual(OK);

    expect((await seenBy(other)).messages.at(-1)).toMatchObject({ text: "Is it bald?", status: "sent" });
  });
});

describe("OpenAI", () => {
  it("checks each text once, also when another change comes first, and nothing else", async () => {
    const { rooms, store, mayBeOffensive, code, asker, other } = await twoPlaying();
    expect(mayBeOffensive).not.toHaveBeenCalled();
    store.beforeSave = async () => {
      store.beforeSave = () => Promise.resolve();
      await act(rooms, other, code, { type: "setCard", position: 0, down: true });
    };

    await act(rooms, asker, code, { type: "ask", text: "Is it bald?" });
    await act(rooms, other, code, { type: "askToClarify" });
    await act(rooms, asker, code, { type: "ask", text: "Is it very bald?" });
    await act(rooms, other, code, { type: "answer", text: "No" });
    await act(rooms, asker, code, { type: "requestBetter", text: "Really?" });
    await act(rooms, other, code, { type: "dontKnow" });
    // The rules refuse them.
    expect(await rooms.act(asker, code, { type: "ask", text: " " })).toMatchObject({ ok: false });
    expect(await rooms.act(other, code, { type: "answer", text: "Not my turn" })).toMatchObject({ ok: false });
    expect(await rooms.act("a stranger", code, { type: "ask", text: "Who is it?" })).toEqual(refused("room_not_found"));

    expect(mayBeOffensive.mock.calls).toEqual([["Is it bald?"], ["Is it very bald?"], ["No"], ["Really?"]]);
  });

  it("doesn't make anybody else wait while it answers", async () => {
    const { rooms, mayBeOffensive, code, asker, other, seenBy } = await twoPlaying();
    let answer: (isOffensive: boolean) => void = () => {};
    mayBeOffensive.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));

    const asking = rooms.act(asker, code, { type: "ask", text: "Is it bald?" });
    await act(rooms, other, code, { type: "setCard", position: 0, down: true });
    expect((await seenBy(asker)).view).toMatchObject({ phase: "asking", other: { upCount: 23 } });
    answer(false);

    expect(await asking).toEqual(OK);
    expect((await seenBy(other)).messages.at(-1)).toMatchObject({ text: "Is it bald?" });
  });
});

describe("a link", () => {
  it("is refused without asking OpenAI, also if the person sends it anyway", async () => {
    const { rooms, store, mayBeOffensive, code, asker } = await twoPlaying();
    const before = await store.load(code);
    const action: PlayerAction = { type: "ask", text: "Is it in example.com?" };

    for (const sendAnyway of [false, true]) {
      expect(await rooms.act(asker, code, action, sendAnyway)).toEqual(refused("link_not_allowed"));
    }

    expect(await store.load(code)).toEqual(before);
    expect(mayBeOffensive).not.toHaveBeenCalled();
  });
});

it("a person can have any nickname that isn't offensive and has no link, or none", async () => {
  const { rooms, mayBeOffensive } = start();

  expect(await rooms.canBeCalled("Ana")).toBe(true);
  expect(await rooms.canBeCalled(null)).toBe(true);
  expect(await rooms.canBeCalled("rude Ben")).toBe(false);
  expect(await rooms.canBeCalled("ben.gg")).toBe(false);

  expect(mayBeOffensive.mock.calls).toEqual([["Ana"], ["rude Ben"]]);
});
