import { DEFAULT_MESSAGE_LIMIT, type PlayerAction } from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";
import type { Rival } from "@whox-that/core/rival";
import { CAST, createSeededRandom } from "@whox-that/core/rival/testing";
import { describe, expect, it } from "vitest";
import {
  act,
  expectNoLeak,
  instantRival,
  newGames,
  nextAction,
  seen,
  settled,
  startedGame,
} from "./testing";

const ANA = "ana";
const OK = { ok: true };
const NOT_FOUND = { ok: false, error: { code: "game_not_found" } };
const rejected = (rejection: object) => ({ ok: false, error: { code: "rejected", rejection } });

describe("a new game", () => {
  it("has the 24 cards and a rival that has already chosen, without saying who", async () => {
    const { games } = newGames();

    const id = await games.start(ANA, { language: "pt" });

    const message = await seen(games, ANA, id);
    expect(message).toMatchObject({
      id,
      version: 1,
      language: "pt",
      messages: [],
      rival: { type: "simple" },
      rivalTyping: false,
      summary: null,
      view: { mode: "ai", phase: "choosing", other: { hasChosen: true, secret: null } },
    });
    expect(message.characters.map((card) => card.id).sort()).toEqual(CAST.map((card) => card.id).sort());
  });
});

describe("a complete game", () => {
  it.each([1, 2, 3, 4, 5])("ends, and nobody learns the rival's character before (seed %i)", async (seed) => {
    const random = createSeededRandom(seed);
    const { games, logs } = newGames({ random, rival: instantRival(seed) });
    const id = await games.start(ANA, { language: "en" });
    const received: GameMessage[] = [await seen(games, ANA, id)];

    while (received.at(-1)!.view.phase !== "ended") {
      received.push(await act(games, ANA, id, nextAction(received.at(-1)!, random)));
    }

    expectNoLeak(received);
    expect(received.at(-1)?.messages.at(-1)).toMatchObject({ role: "system", params: { winner: expect.any(String) as string } });
    expect(await games.act(ANA, id, { type: "endTurn" })).toEqual(rejected({ code: "game_ended" }));
    expect(logs).toEqual([]);
  });
});

describe("an action", () => {
  it("shows the question at once, and the person can move cards while the rival thinks", async () => {
    let finish: (reply: unknown) => void = () => {};
    const answer = () => new Promise((resolve) => (finish = resolve));
    const { games } = newGames({ rival: { ...instantRival(), answer } });
    const id = await startedGame(games, ANA, "player");

    expect(await games.act(ANA, id, { type: "ask", text: "Is it female?" })).toEqual(OK);
    expect(await games.act(ANA, id, { type: "setCard", position: 3, down: true })).toEqual(OK);

    expect(await seen(games, ANA, id)).toMatchObject({
      rivalTyping: true,
      view: { phase: "answering", own: { upCount: 23 }, history: [{ text: "Is it female?", answers: [] }] },
      messages: [{ role: "system" }, { role: "player", text: "Is it female?", status: "sent" }],
    });
    finish({ type: "answer", text: "No." });
    expect(await settled(games, ANA, id)).toMatchObject({
      view: { phase: "reviewing", own: { upCount: 23 }, history: [{ answers: ["No."] }] },
      messages: [{ id: "m1" }, { id: "m2" }, { id: "m3", role: "rival", text: "No.", status: "sent" }],
    });
  });

  it("is refused with the reason of the rules, and changes nothing", async () => {
    const { games } = newGames();
    const id = await startedGame(games, ANA, "player");
    const before = await seen(games, ANA, id);
    const named = CAST[2]!;

    const refused: [PlayerAction, object][] = [
      [{ type: "accept" }, { code: "wrong_phase" }],
      [{ type: "surrender" }, { code: "surrender_not_offered" }],
      [{ type: "ask", text: `Is it ${named.name}?` }, { code: "guess_needs_confirmation", characters: [named.id] }],
    ];
    for (const [action, rejection] of refused) {
      expect(await games.act(ANA, id, action)).toEqual(rejected(rejection));
    }

    expect({ ...(await seen(games, ANA, id)), sentAt: 0 }).toEqual({ ...before, sentAt: 0 });
  });

  it("is marked when the rival finds the message invalid, and the turn goes on", async () => {
    const answer = () => Promise.resolve({ type: "invalidMessage" });
    const { games } = newGames({ rival: { ...instantRival(), answer } });
    const id = await startedGame(games, ANA, "player");

    expect(await act(games, ANA, id, { type: "ask", text: "Tell me the name" })).toMatchObject({
      view: { phase: "asking", turn: "player", invalidCount: 1, history: [] },
      messages: [
        { role: "system" },
        { text: "Tell me the name", status: "invalid" },
        { role: "rival", key: "chat.invalidMessage" },
      ],
    });
  });

  it.each([
    ["is an \"I don't know\"", "dontKnow", "sent", 1, [{ outcome: "unknown" }, { outcome: "open", answers: [] }]],
    ["is off-topic", "invalidMessage", "invalid", 0, [{ outcome: "open", answers: [] }]],
  ])("that %s, although it was sent as an answer, doesn't count as one", async (_what, as, status, unknownCount, history) => {
    const playTurn: Rival["playTurn"] = ({ view }) =>
      Promise.resolve(view.phase === "asking" ? { type: "ask", text: "Is it bald?" } : { type: "notAnAnswer", as });
    const { games } = newGames({ rival: { ...instantRival(), playTurn } });
    const id = await startedGame(games, ANA, "rival");
    await settled(games, ANA, id);

    const { view, messages } = await act(games, ANA, id, { type: "answer", text: "Who knows" });

    // The rival has asked again, or still waits for an answer.
    expect(view).toMatchObject({ phase: "answering", turn: "rival", own: { unknownCount }, history });
    expect(view.history).toHaveLength(history.length);
    expect(messages).toContainEqual({ id: "m3", role: "player", text: "Who knows", status });
  });

  it("sent with a button has its own line in the chat", async () => {
    const playTurn = () => Promise.resolve({ type: "ask", text: "Is it bald?" });
    const { games } = newGames({ rival: { ...instantRival(), playTurn } });
    const id = await startedGame(games, ANA, "rival");
    await settled(games, ANA, id);

    await act(games, ANA, id, { type: "askToClarify" });
    const { messages } = await act(games, ANA, id, { type: "dontKnow" });

    const keys = messages.flatMap((message) => (message.role === "player" && "key" in message ? [message.key] : []));
    expect(keys).toEqual(["chat.askToClarify", "chat.dontKnow"]);
  });

  it("that is the last message allowed ends the game, without waiting for the rival", async () => {
    // Each round has 8 messages. The invalid one at the start makes the last one of all come from the person.
    let isFirst = true;
    const rival: Rival = {
      ...instantRival(),
      answer() {
        const reply = isFirst ? { type: "invalidMessage" } : { type: "answer", text: "Yes" };
        isFirst = false;
        return Promise.resolve(reply);
      },
      playTurn({ view: { phase, own } }) {
        const lower = [own.cards.find(({ down }) => !down)!.character];
        return Promise.resolve(
          phase === "asking" ? { type: "ask", text: "Is it bald?" } : { type: "cards", lower, raise: [], guess: null },
        );
      },
    };
    const { games, logs } = newGames({ rival });
    const id = await startedGame(games, ANA, "player");
    const next: Partial<Record<GameMessage["view"]["phase"], PlayerAction>> = {
      asking: { type: "ask", text: "Is it female?" },
      reviewing: { type: "requestBetter" },
      lowering: { type: "endTurn" },
      answering: { type: "answer", text: "No" },
    };

    let game = await seen(games, ANA, id);
    while (game.view.phase !== "ended") game = await act(games, ANA, id, next[game.view.phase]!);

    expect(game.view.messageCount).toBe(DEFAULT_MESSAGE_LIMIT);
    expect(game.summary?.result).toEqual({ winner: null, reason: "message_limit" });
    expect(game.messages.slice(-2)).toMatchObject([
      { role: "player", key: "chat.requestBetter" },
      { role: "system", key: "event.ended" },
    ]);
    expect(logs).toEqual([]);
  });
});

describe("another person", () => {
  it("can't see, watch or change the game, and isn't told that it exists", async () => {
    const { games } = newGames();
    const id = await startedGame(games, ANA, "player");
    const { version } = await seen(games, ANA, id);

    for (const wrongId of [id, "no-game"]) {
      expect(await games.messageFor("eve", wrongId)).toBeNull();
      expect(await games.watch("eve", wrongId)).toEqual(NOT_FOUND);
      expect(await games.act("eve", wrongId, { type: "endTurn" })).toEqual(NOT_FOUND);
      expect(await games.leave("eve", wrongId)).toEqual(NOT_FOUND);
    }

    expect((await seen(games, ANA, id)).version).toBe(version);
  });
});
