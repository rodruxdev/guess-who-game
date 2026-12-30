import { type Character, conceptTruth, factsOf, questionsFor } from "@whox-that/core/characters";
import type { PlayerAction } from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";
import { BRAM } from "@whox-that/core/rival/testing";
import { expect, it, vi } from "vitest";
import { act, ANA, BEN, expectNoLeak, gameSeen, inTurn, newRooms, playing } from "./testing";

const truthOf = (character: Character, code: string) => conceptTruth(character, { any: factsOf(code) });

/** What an honest person does next, who knows only what they receive and never writes. */
function nextAction({ view, characters }: GameMessage): PlayerAction {
  const find = (id: string | null) => characters.find((character) => character.id === id)!;
  const asked = view.history.filter((entry) => entry.type === "ready");
  const own = asked.filter(({ side }) => side === "player");
  if (view.phase === "answering") {
    const truth = truthOf(find(view.own.secret), asked.at(-1)!.question);
    return truth === null ? { type: "dontKnow" } : { type: "answerReady", answer: truth ? "yes" : "no" };
  }
  if (view.phase === "asking") {
    const guessed = view.history.flatMap((entry) => (entry.type === "guess" && entry.side === "player" ? [entry.character] : []));
    const possible = view.own.cards.filter(({ character, down }) => !down && !guessed.includes(character));
    const left = possible.map(({ character }) => find(character));
    const useful = questionsFor(left).filter(
      ({ code }) => !own.some(({ question }) => question === code) && left.some((one) => truthOf(one, code) === false),
    );
    // The first time, one that Ben can't answer, so the game has the three answers.
    const next = own.length === 0 ? useful.find(({ code }) => truthOf(BRAM, code) === null) : useful[0];
    return next ? { type: "askReady", question: next.code } : { type: "guess", character: left[0]!.id };
  }
  const { question, answer } = own.at(-1)!;
  const position = view.own.cards.findIndex(
    ({ character, down }) => !down && truthOf(find(character), question) === (answer === "no"),
  );
  return position >= 0 ? { type: "setCard", position, down: true } : { type: "endTurn" };
}

/** Ana and Ben play until the end, with all that each one receives. */
async function wholeGame() {
  const mayBeOffensive = vi.fn(() => Promise.resolve(true));
  const { rooms } = newRooms({ mayBeOffensive });
  const code = await playing(rooms);
  const received: GameMessage[] = [];
  for (let step = 0; step < 1_000; step++) {
    const games = { [ANA]: await gameSeen(rooms, ANA, code), [BEN]: await gameSeen(rooms, BEN, code) };
    received.push(games[ANA], games[BEN]);
    if (games[ANA].view.phase === "ended") return { received, mayBeOffensive };
    await expectNoLeak(rooms, code);
    const person = games[ANA].view.toAct === "player" ? ANA : BEN;
    await act(rooms, person, code, nextAction(games[person]));
  }
  throw new Error("The game never ended");
}

/** All the texts inside a value, without the names of its fields. */
const textsIn = (value: unknown): string[] =>
  typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(textsIn) : [];

it("two friends can play a whole game without writing", async () => {
  const { received, mayBeOffensive } = await wholeGame();

  const [ana, ben] = received.slice(-2) as [GameMessage, GameMessage];
  expect(ana.view.result?.reason).toBe("correct_guess");
  expect(ben.view.result).toEqual({ ...ana.view.result, winner: ana.view.result?.winner === "player" ? "rival" : "player" });
  const answers = ana.view.history.flatMap((entry) => (entry.type === "ready" ? [entry.answer] : []));
  expect(new Set(answers)).toEqual(new Set(["yes", "no", "dontKnow"]));
  expect(ana.messages.filter(({ role }) => role !== "system")).toHaveLength(answers.length * 2);
  expect(ana.summary?.history).toEqual(ana.view.history);
  expect(mayBeOffensive).not.toHaveBeenCalled();
});

it("no message of such a game has a free text of a person", async () => {
  const { received } = await wholeGame();

  expect(received.at(-1)?.messages.length).toBeGreaterThan(10);
  for (const { messages, view, summary, characters } of received) {
    expect(messages.filter((message) => "text" in message)).toEqual([]);
    expect(view.history.filter(({ type }) => type === "question")).toEqual([]);
    // Everything else is a code, and a code has no spaces. Only a guess has the name of a character.
    const names = characters.map(({ name }) => name);
    const texts = textsIn({ messages, view, summary }).filter((text) => !names.includes(text));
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
