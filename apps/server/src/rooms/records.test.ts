import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Entry, Report } from "../records";
import {
  act,
  ANA,
  BEN,
  choose,
  CHOSEN,
  contentOf,
  gameSeen,
  goAway,
  inTurn,
  MemoryRoomStore,
  newRooms,
  OK,
  playing,
  refused,
  twoFriends,
} from "./testing";

const GAME = { type: "game", rival: "friend", callMode: false, language: "en", turns: 1 };
const reportsOf = (entries: readonly Entry[]) => entries.filter((entry): entry is Report => entry.type === "report");

/** A room, and what goes to the outbox with it. */
function start() {
  const store = new MemoryRoomStore();
  return { store, outbox: store.outbox, ...newRooms({ store }) };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a game that ends", () => {
  it("is saved in the outbox and delivered, once for each game", async () => {
    const { rooms, outbox, delivered } = start();
    const code = await playing(rooms, { callMode: true });
    const first = (await gameSeen(rooms, ANA, code)).id;
    expect(outbox).toEqual([]);

    await act(rooms, BEN, code, { type: "guess", character: CHOSEN[ANA].id });
    for (const person of [ANA, BEN]) expect(await rooms.rematch(person, code)).toEqual(OK);
    await choose(rooms, code);
    expect(await rooms.start(ANA, code)).toEqual(OK);
    const second = (await gameSeen(rooms, ANA, code)).id;
    for (const times of ["give up", "leave"]) expect(await rooms.leave(ANA, code), times).toEqual(OK);

    const inCall = { ...GAME, callMode: true, winner: "person", turns: 0, endedAt: Date.now() };
    expect(outbox).toEqual([
      { ...inCall, id: first, reason: "correct_guess" },
      { ...inCall, id: second, reason: "surrender" },
    ]);
    expect(delivered).toEqual(outbox);
  });

  it("isn't kept if it never started", async () => {
    const { rooms, outbox, delivered } = start();
    const code = await twoFriends(rooms);
    await choose(rooms, code);

    expect(await rooms.leave(BEN, code)).toEqual(OK);

    expect([outbox, delivered]).toEqual([[], []]);
  });

  it("is delivered only by the change that was saved", async () => {
    const { rooms, store, outbox, delivered } = start();
    const code = await playing(rooms);
    store.beforeSave = () => {
      store.beforeSave = () => Promise.resolve();
      return goAway(rooms, ANA, code);
    };

    expect(await rooms.leave(BEN, code)).toEqual(OK);

    expect(outbox).toMatchObject([{ reason: "surrender" }]);
    expect(delivered).toEqual(outbox);
  });
});

describe("a report", () => {
  it("goes with the game that it ends, and has only what the other person wrote", async () => {
    const { rooms, outbox, delivered } = start();
    const code = await playing(rooms, { language: "es" });
    const { id } = await gameSeen(rooms, ANA, code);
    const [asker, other] = await inTurn(rooms, code);
    await act(rooms, asker, code, { type: "ask", text: "Our little secret?" });
    await act(rooms, other, code, { type: "answer", text: "Who knows" });

    expect(await rooms.report(other, code, "offensive")).toEqual(OK);

    expect(outbox).toMatchObject([
      { ...GAME, id, language: "es", winner: null, reason: "reported" },
      { type: "report", reason: "offensive", language: "es" },
    ]);
    expect(delivered).toEqual(outbox);
    const [report] = reportsOf(outbox);
    // Ana created the room, so she is the "player" in the state.
    expect(report?.id).toBe(`${id}/${other === ANA ? "player" : "rival"}`);
    expect(contentOf(report!)).toEqual({ name: asker === ANA ? "Ana" : "Ben", messages: ["Our little secret?"] });
    const text = JSON.stringify(outbox);
    for (const hidden of ["Our little secret?", "Who knows"]) expect(text).not.toContain(hidden);
  });

  it("is saved during a game or after its end, once for each person", async () => {
    const { rooms, outbox } = start();
    const code = await twoFriends(rooms);
    expect(await rooms.report(BEN, code, "unfair")).toEqual(refused("not_available"));
    await choose(rooms, code);
    expect(await rooms.start(ANA, code)).toEqual(OK);

    expect(await rooms.report(BEN, code, "unfair")).toEqual(OK);
    // Nobody avoids a report by ending the game first.
    expect(await rooms.report(ANA, code, "offensive")).toEqual(OK);

    const { id } = await gameSeen(rooms, ANA, code);
    expect(reportsOf(outbox)).toMatchObject([
      { id: `${id}/rival`, reason: "unfair" },
      { id: `${id}/player`, reason: "offensive" },
    ]);
  });
});
