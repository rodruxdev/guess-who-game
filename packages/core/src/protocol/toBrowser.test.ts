import { describe, expect, expectTypeOf, it } from "vitest";
import { type Character, namesFor } from "../characters";
import { createInventedAdapter } from "../characters/testing/inventedAdapter";
import {
  type GameSetup,
  type GameState,
  type GameSummary,
  type GameView,
  type Side,
  summarize,
  turnSummaryAround,
  turnViewAround,
  viewFor,
} from "../game";
import { type Driver, started } from "../game/testing";
import { type ChatMessage, type GameMessage, type RoomMessage, toBrowserSchemas } from "./index";
import { type Plain, withUnknownField } from "./testing";

const { game: gameSchema, room: roomSchema, closed: closedSchema } = toBrowserSchemas;
const { characters } = await createInventedAdapter().loadSet();
const CHOSEN = { player: "resident-1", rival: "resident-2" };

const newGame = (setup: Partial<GameSetup> = {}): Driver =>
  started({ characters: characters.map(({ id }) => id), names: namesFor(characters), ...setup }, CHOSEN);

/** With every kind of entry in its history. */
const finished = (): GameState =>
  newGame()
    .round()
    .do("player", { type: "guess", character: "resident-3" })
    .do("rival", { type: "askReady", question: "traits:wings" })
    .do("player", { type: "dontKnow" })
    .do("rival", { type: "ask", text: "Tall?" })
    .do("player", { type: "askToClarify", text: "How tall?" })
    .do("rival", { type: "endTurn" })
    .do("player", { type: "guess", character: CHOSEN.rival }).state;

const CHAT: ChatMessage[] = [
  { id: "m1", role: "system", key: "event.turnStarted", params: { side: "player", turnNumber: 1 } },
  { id: "m2", role: "player", text: "Long hair?", status: "sent" },
  { id: "m3", role: "rival", text: "Rude words", status: "may_be_offensive" },
  { id: "m4", role: "player", text: "What's the name?", status: "invalid" },
  { id: "m5", role: "rival", key: "chat.invalidMessage", params: {} },
  { id: "m6", role: "player", key: "chat.dontKnow", params: {} },
  { id: "m7", role: "rival", key: "chat.requestBetter", params: {} },
  { id: "m8", role: "rival", key: "chat.askToClarify", params: {} },
  { id: "m9", role: "player", key: "chat.question", params: { question: "hairColor:brown" } },
  { id: "m10", role: "rival", key: "chat.yes", params: {} },
  { id: "m11", role: "rival", key: "chat.no", params: {} },
  { id: "m12", role: "system", key: "event.rivalMovedCards", params: { lowered: 2, raised: 1, upCount: 23 } },
  { id: "m13", role: "system", key: "event.guessed", params: { side: "player", character: "Odo", correct: false } },
  { id: "m14", role: "system", key: "event.ended", params: { winner: "none", reason: "message_limit" } },
];

/** What a server sends when it only passes on what the rules give it. */
const messageOf = (state: GameState, side: Side = "player"): GameMessage => ({
  id: "game-1",
  version: 1,
  sentAt: 1_800_000_000_000,
  language: "es",
  characters,
  view: viewFor(state, side),
  messages: CHAT,
  rival: { type: "person", name: "koala" },
  rivalTyping: false,
  hasAiAnswers: false,
  summary: summarize(state),
});

const accepts = (message: unknown) => gameSchema.safeParse(message).success;

describe("the game", () => {
  it("arrives complete at every step and after the end", () => {
    const game = newGame();
    const states = [
      game.state,
      game.do("player", { type: "ask", text: "Tall?" }).state,
      game.do("rival", { type: "answer", text: "Yes" }).state,
      game.do("player", { type: "accept" }).state,
      newGame()
        .do("player", { type: "askReady", question: "kind:human" })
        .do("rival", { type: "answerReady", answer: "yes" }).state,
      finished(),
      newGame({ callMode: true }).state,
      newGame().do("player", { type: "report" }).state,
    ];
    expect(states.map(({ phase }) => phase)).toEqual([
      "asking",
      "answering",
      "reviewing",
      "lowering",
      "lowering",
      "ended",
      "calling",
      "ended",
    ]);
    for (const state of states) {
      expect(gameSchema.parse(messageOf(state))).toEqual(messageOf(state));
    }
  });

  it("has exactly the types of the rules", () => {
    expectTypeOf<Plain<GameMessage["view"]>>().toEqualTypeOf<Plain<GameView>>();
    expectTypeOf<Plain<GameMessage["summary"]>>().toEqualTypeOf<Plain<GameSummary | null>>();
    expectTypeOf<GameMessage["characters"]>().toEqualTypeOf<readonly Character[]>();
  });

  it("never has the rival's character before the end", () => {
    const message = messageOf(newGame().state);
    const { view, summary } = messageOf(finished());
    const other = { ...message.view.other, secret: view.other.secret };
    expect(other.secret).toBe(CHOSEN.rival);
    expect(accepts(message)).toBe(true);
    expect(accepts({ ...message, view: { ...message.view, other } })).toBe(false);
    expect(accepts({ ...message, summary })).toBe(false);
  });

  it("has a result and a summary exactly when it has ended", () => {
    const playing = messageOf(newGame().state);
    const ended = messageOf(finished());
    const { result } = ended.view;
    expect(result).toEqual({ winner: "player", reason: "correct_guess" });
    expect(accepts({ ...playing, view: { ...playing.view, result } })).toBe(false);
    expect(accepts({ ...ended, view: { ...ended.view, result: null } })).toBe(false);
    expect(accepts({ ...ended, summary: null })).toBe(false);
  });

  it("says who reported the other one, and only after a report", () => {
    const reported = messageOf(newGame().do("rival", { type: "report" }).state);
    const withResult = (message: GameMessage, result: GameMessage["view"]["result"]) =>
      accepts({ ...message, view: { ...message.view, result }, summary: { ...message.summary, result } });
    expect(withResult(reported, { winner: null, reason: "reported", reportedBy: "rival" })).toBe(true);
    expect(withResult(reported, { winner: null, reason: "reported" })).toBe(false);
    expect(withResult(messageOf(finished()), { winner: "player", reason: "surrender", reportedBy: "rival" })).toBe(false);
  });

  it("must be turned around for the second person", () => {
    for (const state of [newGame().state, finished(), newGame().do("rival", { type: "report" }).state]) {
      const message = messageOf(state, "rival");
      const turned = {
        ...message,
        view: turnViewAround(message.view),
        summary: message.summary && turnSummaryAround(message.summary),
      };
      expect(accepts(message)).toBe(false);
      expect(gameSchema.parse(turned)).toEqual(turned);
    }
  });

  it("has nothing unknown in any of its parts", () => {
    const message = messageOf(finished());
    expect(accepts(message)).toBe(true);
    for (const changed of withUnknownField(message)) expect(accepts(changed)).toBe(false);
  });

  it("says who the rival is, and whether the AI stopped", () => {
    const message = messageOf(newGame({ mode: "ai" }).state);
    for (const rival of [
      { type: "person", name: null },
      { type: "ai", hasStopped: true, isResting: false },
      { type: "simple" },
    ]) {
      expect(gameSchema.parse({ ...message, rival }).rival).toEqual(rival);
    }
    for (const rival of [
      { type: "person" },
      { type: "person", name: "Ana" },
      { type: "ai", hasStopped: true },
      { type: "simple", hasStopped: true },
      { type: "robot" },
    ]) {
      expect(accepts({ ...message, rival })).toBe(false);
    }
  });

  it.each([
    ["a version that isn't a whole number", { version: 1.5 }],
    ["no time, because the deadlines need it", { sentAt: undefined }],
    ["23 characters", { characters: characters.slice(1) }],
    ["a text with an unknown mark", { messages: [{ ...CHAT[1], status: "funny" }] }],
    ["an event that a person says", { messages: [{ ...CHAT[0], role: "rival" }] }],
    ["an event with the parameters of another", { messages: [{ ...CHAT[0], params: { winner: "none" } }] }],
    ["a question with an unknown code", { messages: [{ ...CHAT[8], params: { question: "hairColor:purple" } }] }],
    ["a question with a code and a text", { messages: [{ ...CHAT[8], text: "Hello" }] }],
    ["an answer with a text", { messages: [{ ...CHAT[9], text: "Hello" }] }],
    ["an unknown event", { messages: [{ ...CHAT[4], key: "chat.other" }] }],
  ])("can't have %s", (_, change) => {
    const message = messageOf(newGame().state);
    expect(accepts(message)).toBe(true);
    expect(accepts({ ...message, ...change })).toBe(false);
  });
});

describe("the room", () => {
  const person = { name: null, connected: true, hasChosen: false, wantsRematch: false };
  const waiting: RoomMessage = {
    code: "AB2XYZ",
    version: 1,
    sentAt: 1_800_000_000_000,
    settings: { language: "en", timerMinutes: null, callMode: true },
    state: "waiting",
    gameId: null,
    player: person,
    rival: null,
    admin: "player",
    adminChangeAt: null,
    closesAt: null,
  };
  const choosing: RoomMessage = {
    ...waiting,
    state: "choosing",
    gameId: "game-1",
    rival: { ...person, name: "koala", connected: false, hasChosen: true },
    admin: "rival",
    adminChangeAt: 1_800_000_000_000,
  };

  it("says who is there, who the admin is and what they have done", () => {
    for (const room of [waiting, choosing, { ...choosing, state: "playing" }, { ...choosing, state: "ended" }]) {
      expect(roomSchema.parse(room)).toEqual(room);
    }
  });

  it.each([
    ["an unknown state", { state: "closed" }],
    ["no version, because messages can arrive late", { version: undefined }],
    ["no time, because the change of admin needs it", { sentAt: undefined }],
    ["a timer in call mode", { settings: { ...waiting.settings, timerMinutes: 1 } }],
    ["nobody to receive it", { player: null }],
    ["a name that isn't in the list", { player: { ...person, name: "Ana" } }],
  ])("can't have %s", (_, change) => {
    expect(roomSchema.safeParse({ ...choosing, ...change }).success).toBe(false);
  });

  it("has nothing unknown in any of its parts, such as a character", () => {
    for (const changed of withUnknownField(choosing)) {
      expect(roomSchema.safeParse(changed).success).toBe(false);
    }
  });
});

describe("the end of what a person watches", () => {
  it("says why, and nothing else", () => {
    for (const reason of ["opened_elsewhere", "room_closed", "lost"]) {
      expect(closedSchema.parse({ reason })).toEqual({ reason });
    }
    expect(closedSchema.safeParse({}).success).toBe(false);
    expect(closedSchema.safeParse({ reason: "bored" }).success).toBe(false);
    expect(closedSchema.safeParse({ reason: "room_closed", code: "AB2XYZ" }).success).toBe(false);
  });
});
