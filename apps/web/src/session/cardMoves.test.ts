// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { namesFor } from "@whox-that/core/characters";
import { applyAction, createGame, type GameState, summarize, viewFor } from "@whox-that/core/game";
import { CAST, play } from "@whox-that/core/rival/testing";
import { createGameSession } from "./gameSession";
import { adapterFor, FakeHttp, FakeSocket, gameMessage, guest, roomMessage } from "./testing";

const ROOM = { roomCode: "AB2XYZ" };
const OK = { ok: true };
const refused = (code: string) => ({ ok: false, error: { code } });
const UNCHANGED = { ok: false, error: { code: "rejected", rejection: { code: "card_unchanged" } } };

const card = (position: number, down: boolean) => ({ type: "setCard", position, down }) as const;
const START = play(
  createGame({ characters: CAST.map(({ id }) => id), names: namesFor(CAST), mode: "human", timerMinutes: 1 }, () => 0),
  ["player", { type: "choose", character: CAST[0]!.id }],
  ["rival", { type: "choose", character: CAST[1]!.id }],
  ["player", { type: "start" }],
);
/** The same game, where the server has moved these cards of the person. */
const withCards = (state: GameState, ...moves: [position: number, down: boolean][]) =>
  play(state, ...moves.map(([position, down]) => ["player", card(position, down)] as const));
/** From something else: the friend moves a card, or the time of the turn is over. */
const friendMoved = (state: GameState) => play(state, ["rival", card(0, true)]);
function timeOver(state: GameState): GameState {
  const result = applyAction(state, "player", { type: "tick" }, { now: state.deadline! });
  if (!result.ok) throw new Error(result.rejection.code);
  return result.state;
}

let socket: FakeSocket;
let version: number;
beforeEach(() => {
  vi.useFakeTimers();
  socket = new FakeSocket();
  version = 0;
});
afterEach(() => void vi.useRealTimers());

const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const messageOf = (state: GameState, id = "game-1") =>
  gameMessage({ id, version: ++version, view: viewFor(state, "player"), summary: summarize(state) });
function show(state: GameState, id?: string): void {
  socket.receive("game", messageOf(state, id));
}
/** To the act with this number, starting with 0, or to the last message without it. */
async function reply(body: unknown, act?: number): Promise<void> {
  const acts = socket.sent.filter(({ name }) => name === "act");
  (act === undefined ? socket.sent.at(-1)! : acts[act]!).answer(body);
  await settle();
}

/** In a room, in the middle of a game. */
async function playing() {
  const http = new FakeHttp();
  const session = createGameSession({ adapter: adapterFor(), fetch: http.fetch, io: () => socket });
  session.goHome();
  http.answer(guest(ROOM));
  await settle();
  session.resume();
  socket.open();
  socket.receive("room", roomMessage({ state: "playing" }));
  show(START);
  await reply(OK);

  /** The positions of the cards that the person sees down. The number has to say the same. */
  const down = () => {
    const { cards, upCount } = session.getSnapshot().game!.view.own;
    const positions = cards.flatMap((one, position) => (one.down ? [position] : []));
    expect(upCount).toBe(cards.length - positions.length);
    return positions;
  };
  /** All that the person has seen since the first card. */
  const seen: number[][] = [];
  session.subscribe(() => void (session.getSnapshot().game && seen.push(down())));
  const move = (position: number, isDown = true) => void session.act(card(position, isDown));
  return { session, down, seen, move, back: () => session.getSnapshot().cardsBack };
}

describe("a card that the person moves", () => {
  it("is shown at once, and the game of the server isn't changed", async () => {
    const { session, down, move } = await playing();
    const game = messageOf(START);
    const before = structuredClone(game);
    socket.receive("game", game);
    move(3);
    expect(down()).toEqual([3]);
    expect(socket.sent.at(-1)).toMatchObject({ name: "act", data: { action: card(3, true) } });
    expect(game).toEqual(before);
    expect(session.getSnapshot().game).toMatchObject({ version: game.version, messages: game.messages });
  });

  it.each<[string, (string | GameState)[]]>([
    ["the reply comes before the game", ["ok", withCards(START, [3, true])]],
    ["the reply comes after the game", [withCards(START, [3, true]), "ok"]],
    ["the friend moves one meanwhile", [friendMoved(START), "ok", withCards(friendMoved(START), [3, true])]],
    ["an older game comes after the reply", ["ok", friendMoved(START), withCards(friendMoved(START), [3, true])]],
    ["the time of the turn is over meanwhile", [timeOver(START), "ok", withCards(timeOver(START), [3, true])]],
  ])("never jumps when %s, and then only the server counts", async (_, events) => {
    const { seen, move, down, back } = await playing();
    move(3);
    for (const event of events) {
      if (typeof event === "string") await reply(OK);
      else show(event);
    }
    expect(seen.length).toBeGreaterThan(1);
    for (const positions of seen) expect(positions).toEqual([3]);
    expect(back()).toEqual([]);
    // One more, because the last one can come before the reply. After it nothing waits.
    show(withCards(START, [3, true]));
    show(START);
    expect(down()).toEqual([]);
  });

  it("goes back when the server refuses it, and gives the reason", async () => {
    const { session, down, move, back } = await playing();
    const replied = session.act(card(3, true));
    expect(back()).toEqual([]);
    await reply(refused("too_many_messages"));
    expect(await replied).toEqual(refused("too_many_messages"));
    expect(down()).toEqual([]);
    expect(back()).toEqual([3]);
    // Until the next one, so a screen reader hears it again if that one also goes back.
    move(3);
    expect(back()).toEqual([]);
    expect(down()).toEqual([3]);
  });

  it("isn't shown if it can't be sent", async () => {
    const { session, down, back } = await playing();
    socket.lose();
    const sent = socket.sent.length;
    expect(await session.act(card(3, true))).toEqual(refused("unreachable"));
    expect(socket.sent).toHaveLength(sent);
    expect(down()).toEqual([]);
    expect(back()).toEqual([]);
  });

  it("is sent before what the person does next", async () => {
    const { session, move } = await playing();
    move(3);
    void session.act({ type: "endTurn" });
    move(4);
    void session.act({ type: "guess", character: CAST[1]!.id });
    const actions = socket.sent.slice(1).map(({ data }) => (data as { action: object }).action);
    expect(actions).toEqual([
      card(3, true),
      { type: "endTurn" },
      card(4, true),
      { type: "guess", character: CAST[1]!.id },
    ]);
  });
});

describe("the same card twice", () => {
  it("never jumps, although each game comes after both replies", async () => {
    const { down, seen, move } = await playing();
    move(3);
    move(3, false);
    expect(down()).toEqual([]);
    seen.length = 0;
    await reply(OK, 0);
    await reply(OK, 1);
    show(withCards(START, [3, true]));
    show(withCards(START, [3, true], [3, false]));
    for (const positions of seen) expect(positions).toEqual([]);
    // The last one had it, so nothing waits.
    show(withCards(START, [3, true]));
    expect(down()).toEqual([3]);
  });

  it("never jumps when only the last game comes", async () => {
    const { down, move } = await playing();
    move(3);
    move(3, false);
    await reply(OK, 0);
    await reply(OK, 1);
    show(withCards(START, [3, true], [3, false]));
    expect(down()).toEqual([]);
  });

  it("stays as the person wanted last when the first one is refused", async () => {
    const { seen, move, back } = await playing();
    move(3);
    move(3, false);
    seen.length = 0;
    await reply(refused("too_many_messages"), 0);
    await reply(UNCHANGED, 1);
    expect(seen.length).toBeGreaterThan(0);
    for (const positions of seen) expect(positions).toEqual([]);
    expect(back()).toEqual([]);
  });

  it.each([true, false])("goes back to the first one when the last one is refused (the game was there: %s)", async (isThere) => {
    const { down, move, back } = await playing();
    move(3);
    move(3, false);
    await reply(OK, 0);
    if (isThere) show(withCards(START, [3, true]));
    expect(down()).toEqual([]);
    await reply(refused("too_many_messages"), 1);
    expect(down()).toEqual([3]);
    expect(back()).toEqual([3]);
  });
});

describe("several cards", () => {
  it("wait each one for its own reply, and only the refused ones go back", async () => {
    const { down, move, back } = await playing();
    for (const position of [3, 4, 5, 6]) move(position);
    expect(down()).toEqual([3, 4, 5, 6]);
    // The server refuses at once when there are too many, before it replies to the others.
    await reply(refused("too_many_messages"), 2);
    expect(down()).toEqual([3, 4, 6]);
    await reply(OK, 0);
    await reply(refused("server_error"), 1);
    await reply(OK, 3);
    expect(down()).toEqual([3, 6]);
    expect(back()).toEqual([5, 4]);
    show(withCards(START, [3, true], [6, true]));
    expect(down()).toEqual([3, 6]);
  });
});

describe("a card without a reply", () => {
  it.each<[string, GameState, number[], number[]]>([
    ["had it", withCards(START, [3, true]), [3], []],
    ["didn't have it", START, [], [3]],
  ])("stays while the connection is lost, and then is as the server says, which %s", async (_, state, shown, goneBack) => {
    const { down, move, back } = await playing();
    move(3);
    socket.lose();
    await settle();
    expect(down()).toEqual([3]);
    socket.open();
    show(state);
    // Until here it could be a game from before.
    expect(down()).toEqual([3]);
    await reply(OK);
    expect(down()).toEqual(shown);
    expect(back()).toEqual(goneBack);
  });

  it("is asked for after 10 seconds, with the ones that came after it", async () => {
    const { session, down, move, back } = await playing();
    move(3);
    await settle(5_000);
    move(4);
    await settle(5_000);
    expect(session.getSnapshot().connection).toBe("lost");
    expect(socket.sent.at(-1)).toMatchObject({ name: "watch", data: ROOM });
    expect(down()).toEqual([3, 4]);
    show(withCards(START, [4, true]));
    await reply(OK);
    expect(down()).toEqual([4]);
    expect(back()).toEqual([3]);
  });

  it("stays while the person asks a rival that has stopped, because the server has it first", async () => {
    const { session, seen, move } = await playing();
    move(3);
    session.watchAgain();
    await reply(OK, 0);
    show(withCards(START, [3, true]));
    await reply(OK);
    for (const positions of seen) expect(positions).toEqual([3]);
  });
});

describe("nothing waits any more", () => {
  it.each<[string, () => void | Promise<void>, number[]]>([
    ["the game ends", () => show(play(START, ["rival", { type: "surrender" }])), []],
    [
      "another game starts",
      () => {
        socket.receive("room", roomMessage({ version: ++version, state: "playing", gameId: "game-2" }));
        show(withCards(START, [7, true]), "game-2");
      },
      [7],
    ],
    ["the game is opened in another place", () => socket.receive("closed", { reason: "opened_elsewhere" }), []],
  ])("when %s", async (_, happen, shown) => {
    const { down, move, back } = await playing();
    move(3);
    move(4);
    await reply(OK, 0);
    await happen();
    expect(down()).toEqual(shown);
    // A reply that is late says nothing about what is on the screen now, also when more arrives.
    await reply(OK, 1);
    await happen();
    expect(down()).toEqual(shown);
    expect(back()).toEqual([]);
  });

  it("when the turn has ended and the server has replied", async () => {
    const { session, down, move } = await playing();
    move(3);
    void session.act({ type: "endTurn" });
    await reply(OK, 0);
    await reply(OK, 1);
    const ended = play(withCards(START, [3, true]), ["player", { type: "endTurn" }]);
    show(ended);
    expect(down()).toEqual([3]);
    show(withCards(ended, [3, false]));
    expect(down()).toEqual([]);
  });

  it("after going home", async () => {
    const { session, move, back } = await playing();
    move(3);
    session.goHome();
    await settle();
    expect(session.getSnapshot().game).toBeNull();
    expect(back()).toEqual([]);
  });
});
