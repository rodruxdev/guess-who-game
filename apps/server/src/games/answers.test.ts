import type { Rival } from "@whox-that/core/rival";
import { CAST } from "@whox-that/core/rival/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Report } from "../records";
import { act, aiLike, contentOf, instantRival, MemoryStore, newGames, seen, startedGame } from "./testing";

const ANA = "ana";
const OK = { ok: true };
const NOT_AVAILABLE = { ok: false, error: { code: "not_available" } };
const QUESTION = "Is it female?";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Always answers the same, so only the order of the messages tells its answers apart. */
const answer: Rival["answer"] = ({ view }) => {
  const last = view.history.at(-1);
  const isFirst = last?.type === "question" && last.answers.length === 0;
  return Promise.resolve({ type: "answer", text: isFirst ? "Yes" : "Yes, she is" });
};

/** A game where the rival has answered twice, in the messages m3 and m5. */
async function answeredGame(opponent: "ai" | "simple") {
  const store = new MemoryStore();
  const rival = { ...instantRival(), answer };
  const { games, delivered } = newGames({ store, rival, ai: aiLike(rival) });
  const id = await startedGame(games, ANA, "player", opponent);
  await act(games, ANA, id, { type: "ask", text: QUESTION });
  await act(games, ANA, id, { type: "requestBetter", text: "Yes" });
  const { secret } = (await store.load(id))!.state.sides.rival;
  const character = CAST.find((card) => card.id === secret)!.name;
  const reports = () => store.outbox.filter((entry): entry is Report => entry.type === "report");
  return { games, store, delivered, id, character, reports };
}

it("keeps the reported answer with its question and the character, and the person learns nothing new", async () => {
  const { games, store, delivered, id, character, reports } = await answeredGame("ai");
  const before = await seen(games, ANA, id);
  const { lastActionAt } = (await store.load(id))!;
  await vi.advanceTimersByTimeAsync(1_000);

  expect(await games.report(ANA, id, "m5", "wrong_answer")).toEqual(OK);

  const [report] = reports();
  expect(report).toMatchObject({ id: `${id}/m5`, reportedAt: Date.now(), reason: "wrong_answer", language: "en" });
  expect(contentOf(report!)).toEqual({ character, question: QUESTION, answer: "Yes, she is" });
  expect(JSON.stringify(report)).not.toContain(character);
  expect(delivered).toEqual(reports());
  const { version, sentAt } = await seen(games, ANA, id);
  expect(await seen(games, ANA, id)).toEqual({ ...before, version, sentAt });
  expect((await store.load(id))!.lastActionAt).toBe(lastActionAt);
});

it("takes the report of another answer after the end, without a reason", async () => {
  const { games, id, character, reports } = await answeredGame("ai");
  expect(await games.leave(ANA, id)).toEqual(OK);

  // The second time has the same id, so only one stays.
  for (const times of ["first", "second"]) expect(await games.report(ANA, id, "m3", null), times).toEqual(OK);

  expect(reports().map((report) => [report.id, report.reason])).toEqual([[`${id}/m3`, null], [`${id}/m3`, null]]);
  expect(contentOf(reports()[0]!)).toEqual({ character, question: QUESTION, answer: "Yes" });
});

it("refuses what isn't an answer of the AI in a game of this person", async () => {
  const { games, id, reports } = await answeredGame("ai");
  const { messages } = await seen(games, ANA, id);
  expect(messages.map((message) => ("text" in message ? message.text : message.key))).toEqual([
    "event.turnStarted",
    QUESTION,
    "Yes",
    "Yes",
    "Yes, she is",
  ]);

  // The m4 is the person's, and says the same as the answer before it.
  for (const messageId of ["m1", "m2", "m4", "m6", id]) {
    expect(await games.report(ANA, id, messageId, null)).toEqual(NOT_AVAILABLE);
  }
  expect(await games.report("eve", id, "m3", null)).toEqual({ ok: false, error: { code: "game_not_found" } });
  const simple = await answeredGame("simple");
  expect(await simple.games.report(ANA, simple.id, "m3", null)).toEqual(NOT_AVAILABLE);

  expect([...reports(), ...simple.reports()]).toEqual([]);
});
