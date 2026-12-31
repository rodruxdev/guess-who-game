import type { ChatMessage, GameMessage, RoomMessage } from "@whox-that/core/protocol";
import { BRAM, MIRA, play } from "@whox-that/core/rival/testing";
import { expect, it } from "vitest";
import { news } from "./news";
import { type Place, withGame, withRoom } from "./situation";
import { ANA, gameOf, newState, roomOf, situationOf, started } from "./testing";

const GAME: Place = { gameId: "game-1" };
const turn = (side: "player" | "rival", turnNumber: number): ChatMessage => ({
  id: `m${turnNumber}`,
  role: "system",
  key: "event.turnStarted",
  params: { side, turnNumber },
});
const text = (role: "player" | "rival", words: string): ChatMessage => ({ id: "m", role, text: words, status: "sent" });

/** The lines after each message, when they arrive in this order. */
function tell(place: Place, ...messages: (RoomMessage | GameMessage)[]): string[][] {
  let now = situationOf({ place });
  return messages.map((message) => {
    const next = "code" in message ? withRoom(now, message) : withGame(now, message);
    const lines = news(now, next);
    now = next;
    return lines;
  });
}

it("tells what happens in a room before the start, and shows the cards once", () => {
  const joined = roomOf({ version: 2, state: "choosing", gameId: "game-1", rival: { ...ANA, connected: false } });
  const chosen = play(newState(), ["player", { type: "choose", character: MIRA.id }]);
  const [created, entered, dealt = [], ...others] = tell(
    { roomCode: "AB2XYZ" },
    roomOf(),
    joined,
    gameOf(newState(), { version: 2 }),
    { ...joined, version: 3, player: { ...joined.player, hasChosen: true } },
    gameOf(chosen, { version: 3 }),
    { ...joined, version: 4, rival: { ...ANA, hasChosen: true } },
    gameOf(chosen, { version: 4 }),
    roomOf({ version: 5 }),
  );

  const waiting = "Waiting for a friend, who can join with the code AB2XYZ.";
  expect(created).toEqual([
    "You are in the room AB2XYZ, without a timer.",
    "You are the admin, who starts the game.",
    waiting,
  ]);
  expect(entered).toEqual(["Koala is in the room, but isn't connected."]);
  // The title, 8 rows of 3 cards, how many are up, and what to do.
  expect(dealt).toHaveLength(11);
  expect(dealt[1]).toMatch(/^ 1 {3}Mira Vale +2 {3}Bram Oldfield +3 {3}ExtraA$/);
  expect(dealt.at(-1)).toBe("Choose your character with /choose and the number of its card.");
  expect(others).toEqual([
    [],
    ["Your character is Mira Vale (card 1).", "Koala has to choose a character."],
    ["Koala is connected.", "Koala has chosen a character.", "Both have chosen. Start with /start."],
    [],
    ["Koala has left the room.", waiting],
  ]);
});

it("tells each step of a turn once", () => {
  const first = started({ mode: "ai" });
  const asked = play(first, ["player", { type: "ask", text: "Tall?" }]);
  const answered = play(asked, ["rival", { type: "answer", text: "Yes" }]);
  const accepted = play(answered, ["player", { type: "accept" }]);
  const lowered = play(accepted, ["player", { type: "setCard", position: 2, down: true }]);
  const ended = play(lowered, ["player", { type: "endTurn" }]);
  const chat = [turn("player", 1), text("player", "Tall?"), text("rival", "Yes"), turn("rival", 2)];
  const [start = [], ...steps] = tell(
    GAME,
    gameOf(first, { messages: chat.slice(0, 1) }),
    gameOf(asked, { version: 2, messages: chat.slice(0, 2) }),
    gameOf(answered, { version: 3, messages: chat.slice(0, 3) }),
    gameOf(accepted, { version: 4, messages: chat.slice(0, 3) }),
    gameOf(lowered, { version: 5, messages: chat.slice(0, 3) }),
    gameOf(ended, { version: 6, messages: chat }),
  );

  expect(start.slice(-2)).toEqual(["Turn 1: yours.", "Write a question, or use /guess."]);
  expect(steps).toEqual([
    ['You asked: "Tall?"', "The simple rival has to answer."],
    ['The simple rival answered: "Yes"', "Use /accept if the answer is good, or /better to ask for a better one."],
    ["Lower cards with /lower, and end your turn with /end."],
    ["You lowered ExtraA (card 3)."],
    ["Turn 2: The simple rival's.", "The simple rival has to ask."],
  ]);
});

it("tells the questions, the answers and the cards of a friend, with the time that is left", () => {
  const room = roomOf({ state: "playing", gameId: "game-1", rival: ANA });
  const first = started({ timerMinutes: 2 });
  const passed = play(first, ["player", { type: "endTurn" }]);
  const asked = play(passed, ["rival", { type: "askReady", question: "facialHair:yes" }]);
  const said = { id: "m", params: {} } as const;
  const chat: ChatMessage[] = [
    { ...said, role: "rival", key: "chat.question", params: { question: "facialHair:yes" } },
    { ...said, role: "player", key: "chat.no" },
    { ...said, role: "rival", key: "chat.yes" },
  ];

  const [, start, ...steps] = tell(
    { roomCode: room.code },
    room,
    gameOf(first),
    gameOf(passed, { version: 2, sentAt: 30_000 }),
    gameOf(asked, { version: 3, messages: chat }),
    gameOf(play(asked, ["rival", { type: "setCard", position: 0, down: true }]), { version: 4, messages: chat }),
  );

  expect(start?.at(-1)).toBe("Ask with /questions and /ask, or use /guess. Time left: 2:00.");
  expect(steps).toEqual([
    ["Koala has to ask. Time left: 1:30."],
    [
      'Koala asked: "Does your character have a beard or a mustache?"',
      'You answered: "No"',
      'Koala answered: "Yes"',
      "Answer with /yes, /no or /dontknow. Time left: 2:00.",
    ],
    ["Koala lowered 1 card, and has 23 up."],
  ]);
});

it("tells when a friend stops playing, and when the win can be claimed", () => {
  const before = gameOf(started());
  const { other } = before.view;
  const missed = { ...before.view, other: { ...other, missedTurns: 2 }, claimWinAt: 0 };
  const away = play(started(), ["rival", { type: "disconnect" }]);

  expect(tell(GAME, before, { ...before, version: 2, sentAt: 5, view: missed })[1]).toEqual([
    "The time of Koala is over.",
    "Koala doesn't play. You can win now with /claim.",
  ]);
  expect(tell(GAME, before, gameOf(away, { version: 2, sentAt: 30_000 }))[1]).toEqual([
    "If Koala doesn't come back, you can win with /claim in 1:30.",
  ]);
});

it("tells the cards of the simple rival, who won and both characters", () => {
  const first = started({ mode: "ai" });
  const system = { id: "m", role: "system" } as const;
  const messages: ChatMessage[] = [
    { ...system, key: "event.rivalMovedCards", params: { lowered: 2, raised: 1, upCount: 23 } },
    { ...system, key: "event.guessed", params: { side: "player", character: "Bram Oldfield", correct: true } },
    { ...system, key: "event.ended", params: { winner: "player", reason: "correct_guess" } },
  ];
  const won = play(first, ["player", { type: "guess", character: BRAM.id }]);

  expect(tell(GAME, gameOf(first), gameOf(won, { version: 2, messages }))[1]).toEqual([
    "The simple rival lowered 2 cards and raised 1 card, and has 23 up.",
    "You guessed Bram Oldfield. Right!",
    "The game has ended. You won!",
    "Your character was Mira Vale (card 1). The one of your rival was Bram Oldfield (card 2).",
    "Play again with /rematch, or go out with /leave.",
  ]);
});

it.each([
  ["rival", "surrender", "The game has ended. Koala won! You gave up."],
  ["player", "claimed", "The game has ended. You won! Koala stopped playing."],
  ["none", "abandoned", "The game has ended, and nobody won. You didn't finish it."],
] as const)("tells why the game ended: %s, %s", (winner, reason, line) => {
  const ended: ChatMessage = { id: "m1", role: "system", key: "event.ended", params: { winner, reason } };
  const [, lines] = tell(GAME, gameOf(started()), gameOf(started(), { version: 2, messages: [ended] }));
  expect(lines).toEqual([line]);
});

it.each([
  ["rival", "Koala reported you and left the game. We're sorry that it ended this way."],
  ["player", "You reported Koala."],
] as const)("tells who reported: %s", (side, why) => {
  const params = { winner: "none", reason: "reported" } as const;
  const ended: ChatMessage = { id: "m1", role: "system", key: "event.ended", params };
  const reported = gameOf(play(started(), [side, { type: "report" }]), { version: 2, messages: [ended] });
  const [, lines] = tell(GAME, gameOf(started()), reported);
  expect(lines?.[0]).toBe(`The game has ended, and nobody won. ${why}`);
});

it("ignores a message that is late, or about another place", () => {
  const room = roomOf({ version: 2, gameId: "game-1", rival: ANA });
  const game = gameOf(newState(), { version: 2 });
  const now = situationOf({ room, game });

  expect(withRoom(now, { ...room, version: 1 })).toBe(now);
  expect(withRoom(now, { ...room, version: 3, code: "ZZZZZZ" })).toBe(now);
  expect(withGame(now, { ...game, version: 1 })).toBe(now);
  expect(withGame(now, { ...game, version: 3, id: "game-0" })).toBe(now);
});
