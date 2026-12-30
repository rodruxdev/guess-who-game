import type { PlayerAction } from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";
import { BRAM, MIRA, play } from "@whox-that/core/rival/testing";
import { describe, expect, it } from "vitest";
import { read, type Step } from "./commands";
import { explain } from "./refusals";
import type { Situation } from "./situation";
import { ANA, gameOf, newState, roomOf, situationOf, started } from "./testing";

const room = roomOf({ state: "playing", gameId: "game-1", rival: ANA });
const choosing = situationOf({ room: { ...room, state: "choosing" }, game: gameOf(newState()) });
const asking = situationOf({ room, game: gameOf(started()) });
const calling = situationOf({
  room: { ...room, settings: { ...room.settings, callMode: true } },
  game: gameOf(started({ callMode: true })),
});

const friendAsked = play(started(), ["player", { type: "endTurn" }], ["rival", { type: "askReady", question: "gender:female" }]);
const answeringReady = situationOf({ room, game: gameOf(friendAsked) });

const simple = started({ mode: "ai" });
const simpleAsked = play(simple, ["player", { type: "endTurn" }], ["rival", { type: "ask", text: "Tall?" }]);
const answering = situationOf({ game: gameOf(simpleAsked) });
const stopped = situationOf({ game: gameOf(simpleAsked, { rival: { type: "ai", hasStopped: true, isResting: false } }) });
const over = situationOf({ game: gameOf(play(simple, ["player", { type: "guess", character: BRAM.id }])) });

const act = (...actions: PlayerAction[]): Step => ({
  send: actions.map((action) => ({ name: "act", data: { action } })),
});
const message = (name: "leave" | "rematch" | "start") => ({ send: [{ name, data: {} }] });
const says = (words: string | RegExp): Step => ({ say: [expect.stringMatching(words) as string] });

describe("a text without a command", () => {
  it("is a question or an answer, as the game expects", () => {
    expect(read(" Are they tall? ", asking)).toEqual(act({ type: "ask", text: "Are they tall?" }));
    expect(read("Yes", answering)).toEqual(act({ type: "answer", text: "Yes" }));
  });

  it("isn't sent at another moment, or in call mode", () => {
    expect(read("Hello", choosing)).toEqual(says(/^You can't write a message now\. Choose your character/));
    expect(read("Hello", over)).toEqual(says(/^You can't write a message now\. Play again/));
    expect(read("Hello", calling)).toEqual(says(/no chat in call mode/));
  });

  it("tells what the game waits for if it is empty", () => {
    expect(read("", asking)).toEqual(says(/^Write a question/));
  });
});

describe("a command", () => {
  it.each<[string, Situation, Step]>([
    ["/choose 1", choosing, act({ type: "choose", character: MIRA.id })],
    ["/guess 2", asking, act({ type: "guess", character: BRAM.id })],
    ["/better More, please", asking, act({ type: "requestBetter", text: "More, please" })],
    ["/dontknow", answering, act({ type: "dontKnow" })],
    ["/yes", answeringReady, act({ type: "answerReady", answer: "yes" })],
    ["/no", answeringReady, act({ type: "answerReady", answer: "no" })],
    ["/start", choosing, message("start")],
    ["/report unfair", asking, { send: [{ name: "report", data: { reason: "unfair" } }] }],
    ["/quit", asking, { then: "quit" }],
  ])("%s sends its message", (line, now, step) => {
    expect(read(line, now)).toEqual(step);
  });

  it("moves only the cards that aren't there yet", () => {
    const lowered = play(started(), ["player", { type: "setCard", position: 2, down: true }]);
    const now = situationOf({ room, game: gameOf(lowered) });

    expect(read("/lower 1, 3 24 1", now)).toEqual(
      act({ type: "setCard", position: 0, down: true }, { type: "setCard", position: 23, down: true }),
    );
    expect(read("/raise 3", now)).toEqual(act({ type: "setCard", position: 2, down: false }));
    expect(read("/lower 3", now)).toEqual(says(/already lowered/));
  });

  it.each(["/lower", "/lower 0", "/raise 25", "/lower Mira", "/guess", "/guess 1 2", "/choose 1.5"])(
    "%s needs right numbers",
    (line) => {
      expect(read(line, asking)).toEqual(says(/^Write the number/));
    },
  );

  it("shows the questions of a topic with a number, and asks one of them", () => {
    const { say: lines = [] } = read("/questions Hair", asking);
    expect(lines[0]).toBe(" 1 Does your character have black hair?");
    expect(lines).toContain(" 5 Does your character have long hair?");
    // Nobody in this game has white hair.
    expect(lines.join()).not.toMatch(/white hair|Fire Nation/);
    expect(read("/ask 5", asking)).toEqual(act({ type: "askReady", question: "traits:long-hair" }));

    for (const line of ["/questions", "/questions food"]) expect(read(line, asking)).toEqual(says(/hairAndEyes, faceAndBody/));
    for (const line of ["/ask", "/ask 0", "/ask 114", "/ask hair"]) {
      expect(read(line, asking)).toEqual(says(/^Write the number of a question/));
    }
  });

  it("only gives up after a confirmation", () => {
    expect(read("/giveup", asking)).toEqual(says(/\/giveup yes/));
    expect(read("/giveup yes", asking)).toEqual(act({ type: "surrender" }));
    expect(read("/giveup yes", answering)).toEqual(message("leave"));
    // There, the server would take the person out of the room.
    expect(read("/giveup yes", choosing)).toEqual(says(/Nobody is playing/));
  });

  it("only goes out, or plays again, when nobody is playing", () => {
    expect(read("/leave", asking)).toEqual(says(/You are playing/));
    expect(read("/leave", choosing)).toEqual({ ...message("leave"), then: "menu" });
    expect(read("/leave", over)).toEqual({ then: "menu" });
    expect(read("/rematch", answering)).toEqual(says(/hasn't ended/));
    expect(read("/rematch", over)).toEqual({ then: "playAgain" });
    expect(read("/rematch", asking)).toEqual(message("rematch"));
  });

  it("asks the AI again, or goes on without it", () => {
    expect(read("", stopped)).toEqual(says(/^The AI doesn't answer/));
    for (const [line, choice] of [["/tryagain", "tryAgain"], ["/simple", "simple"]] as const) {
      expect(read(line, stopped)).toEqual({ send: [{ name: "rivalChoice", data: { choice } }] });
    }
  });

  it("reports the last answer of the AI, and not its questions", () => {
    const turn = (side: "player" | "rival", turnNumber: number) =>
      ({ id: `t${turnNumber}`, role: "system", key: "event.turnStarted", params: { side, turnNumber } }) as const;
    const text = (id: string, role: "player" | "rival") => ({ id, role, text: id, status: "sent" }) as const;
    const messages = [turn("player", 1), text("asked", "player"), text("answered", "rival"), turn("rival", 2), text("their question", "rival")];
    const against = (sent: GameMessage["messages"]) =>
      situationOf({ game: gameOf(simpleAsked, { messages: sent, hasAiAnswers: true, rival: { type: "simple" } }) });

    expect(read("/report", against(messages))).toMatchObject({
      send: [{ name: "report", data: { messageId: "answered", reason: "wrong_answer" } }],
    });
    expect(read("/report", against(messages.slice(0, 2)))).toEqual(says(/no answer to report/));
  });

  it("sends anyway only a message that may be offensive", () => {
    const action = { type: "ask", text: "Hey" } as const;
    expect(read("/anyway", { ...asking, offensive: action })).toEqual({
      send: [{ name: "act", data: { action, sendAnyway: true } }],
    });
    expect(read("/anyway", asking)).toEqual(says(/no such message/));
  });

  it.each(["/dance", "/toString", "/"])("%s doesn't exist", (line) => {
    expect(read(line, asking)).toEqual(says(/^There is no command/));
  });
});

it.each<[string, Situation, string]>([
  ["choosing in a room", choosing, "/choose /lower /cards /leave /help /quit"],
  ["my turn with a friend", asking, "/questions /ask /guess /lower /end /cards /report /giveup /help /quit"],
  ["answering a friend", answeringReady, "/yes /no /dontknow /lower /cards /report /giveup /help /quit"],
  ["my turn with the simple rival", situationOf({ game: gameOf(simple) }), "/guess /lower /end /cards /giveup /help /quit"],
  ["answering the simple rival", answering, "/dontknow /clarify /lower /cards /giveup /help /quit"],
  ["an AI that has stopped", stopped, "/dontknow /clarify /lower /cards /tryagain /simple /giveup /help /quit"],
  ["call mode", calling, "/guess /lower /cards /report /giveup /help /quit"],
  ["after a game", over, "/cards /rematch /leave /help /quit"],
])("the help only has what is possible: %s", (_, now, names) => {
  const [, ...commands] = read("/help", now).say ?? [];
  expect(commands.map((line) => line.trim().split(" ")[0]).join(" ")).toBe(names);
});

it("explains that a question with a name is a guess", () => {
  const rejection = { code: "guess_needs_confirmation", characters: [BRAM.id] } as const;
  expect(explain({ code: "rejected", rejection }, asking.game)).toMatch(/names Bram Oldfield \(card 2\).* \/guess/);
});
