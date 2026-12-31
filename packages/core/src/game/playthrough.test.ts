// @vitest-environment node
import { describe, expect, it } from "vitest";
import { type Action, applyAction, type GameState, type Side, viewFor } from "./index";
import { Driver, IDS, newGame, other, seeded } from "./testing";

const SIDES: readonly Side[] = ["player", "rival"];
const ANY_ID = /id-\d\d/;

/** Everything a side receives, minus the places where characters are public or its own. */
function withoutOwnCharacters(state: GameState, side: Side): string {
  const view = viewFor(state, side);
  return JSON.stringify({
    ...view,
    own: { ...view.own, secret: null, cards: null },
    history: view.history.map((entry) =>
      entry.type === "guess" ? { ...entry, character: null } : entry,
    ),
  });
}

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)] as T;
}

/** Mostly sensible actions for the current step, with some that make no sense. */
function randomMove(state: GameState, random: () => number): [Side, Action] {
  const character = pick(IDS, random);
  const position = Math.floor(random() * 26) - 1;
  const anything: Action[] = [
    { type: "choose", character },
    { type: "start" },
    { type: "ask", text: pick(["Tall?", "Is it Katara?", ""], random) },
    { type: "guess", character },
    { type: "answer", text: pick(["Yes", "Katara", "Name7", " "], random) },
    { type: "askReady", question: pick(["kind:human", "traits:wings"], random) },
    { type: "answerReady", answer: pick(["yes", "no"], random) },
    { type: "dontKnow" },
    { type: "requestBetter", text: pick(["Clearer?", "Name3?"], random) },
    { type: "askToClarify", text: pick(["What?", "Katara", ""], random) },
    { type: "accept" },
    { type: "setCard", position, down: random() < 0.7 },
    { type: "endTurn" },
    { type: "surrender" },
    { type: "invalidMessage" },
    { type: "disconnect" },
    { type: "reconnect" },
    { type: "claimWin" },
    { type: "report" },
    { type: "tick" },
  ];
  const { toAct, phase } = viewFor(state, "player");
  if (random() < 0.3 || toAct === null) return [pick(SIDES, random), pick(anything, random)];
  const sensible: Partial<Record<typeof phase, Action["type"][]>> = {
    asking: ["ask", "ask", "askReady", "guess"],
    answering: ["answer", "answer", "answerReady", "answerReady", "dontKnow", "askToClarify"],
    reviewing: ["accept", "accept", "requestBetter"],
    lowering: ["setCard", "setCard", "endTurn", "guess"],
  };
  const type = pick(sensible[phase] ?? [], random);
  return [toAct, anything.find((action) => action.type === type) as Action];
}

function checkInvariants(state: GameState): void {
  const json = JSON.stringify(state);
  expect(JSON.stringify(JSON.parse(json))).toBe(json);
  for (const side of SIDES) {
    const mine = viewFor(state, side);
    const theirs = viewFor(state, other(side));
    // What one side sees of the other matches what the other sees of itself.
    expect(mine.other.down.join()).toBe(theirs.own.cards.map((card) => card.down).join());
    expect(mine.other.upCount).toBe(theirs.own.upCount);
    expect(mine.own.upCount).toBe(mine.own.cards.filter((card) => !card.down).length);
    expect(mine.own.cards.map((card) => card.character).sort().join()).toBe(IDS.join());
    // Texts only against the AI, and codes only between people.
    const never = mine.mode === "ai" ? "ready" : "question";
    expect(mine.history.filter(({ type }) => type === never)).toEqual([]);
    if (mine.phase === "ended") {
      expect(mine.result).not.toBeNull();
      expect(mine.toAct).toBeNull();
    } else {
      expect(mine.result).toBeNull();
      expect(mine.toAct === null).toBe(mine.phase === "choosing" || mine.phase === "calling");
      expect(mine.other.unknownCount).toBeLessThan(10);
      expect(withoutOwnCharacters(state, side)).not.toMatch(ANY_ID);
      if (mine.messageLimit !== null) expect(mine.messageCount).toBeLessThan(mine.messageLimit);
    }
  }
}

/** A step that is always legal for the side to act, so no game can get stuck. */
function expectNotStuck(state: GameState, now: number): void {
  const { mode, phase, toAct } = viewFor(state, "player");
  const isAi = mode === "ai";
  const steps: Partial<Record<typeof phase, Action>> = {
    asking: isAi ? { type: "ask", text: "Tall?" } : { type: "askReady", question: "kind:human" },
    answering: isAi ? { type: "answer", text: "Yes" } : { type: "answerReady", answer: "yes" },
    reviewing: { type: "accept" },
    lowering: { type: "endTurn" },
  };
  const step = steps[phase];
  if (toAct && step) expect(applyAction(state, toAct, step, { now }).ok).toBe(true);
}

describe("seeded random games", () => {
  it("keeps every invariant in 300 games, and AI games always end", () => {
    const reasons = new Set<string>();
    for (let seed = 0; seed < 300; seed++) {
      const random = seeded(seed);
      const mode = seed % 2 === 0 ? "ai" : "human";
      const callMode = seed % 8 === 1;
      const timerMinutes = mode === "human" && !callMode ? pick([null, 1, 2, 5] as const, random) : null;
      const messageLimit = seed % 4 === 0 ? 20 : 100;
      const game = newGame({ mode, timerMinutes, callMode, messageLimit }, random);
      let messages = 0;

      for (let step = 0; step < 2000 && game.state.phase !== "ended"; step++) {
        game.now += Math.floor(random() * 30_000);
        const [side, action] = randomMove(game.state, random);
        const before = JSON.stringify(game.state);
        const result = game.try(side, action);
        if (!result.ok) {
          expect(result.state).toBe(game.state);
          expect(JSON.stringify(result.state)).toBe(before);
          // The only characters a rejection names are those in the sender's own text.
          if (result.rejection.code !== "guess_needs_confirmation") {
            expect(JSON.stringify(result.rejection)).not.toMatch(ANY_ID);
          }
          continue;
        }
        game.state = result.state;
        const isMessage = ["ask", "answer", "askReady", "answerReady", "dontKnow", "requestBetter", "askToClarify", "invalidMessage"];
        if (isMessage.includes(action.type)) messages += 1;
        expect(viewFor(game.state, "player").messageCount).toBe(messages);
        const events = result.events.filter((event) => event.type !== "guessed");
        expect(JSON.stringify(events)).not.toMatch(ANY_ID);
        checkInvariants(game.state);
        expectNotStuck(game.state, game.now);
      }

      if (mode === "ai") expect(game.state.phase).toBe("ended");
      const { result } = viewFor(game.state, "player");
      if (result) reasons.add(result.reason);
    }
    // Proof that the random games reach very different endings.
    expect([...reasons]).toEqual(
      expect.arrayContaining(["correct_guess", "claimed", "surrender", "reported", "message_limit"]),
    );
  }, 60_000);
});

describe("no leaks", () => {
  it.each(["ai", "human"] as const)("shows the player the same whatever the rival chose, holds or lowered: %s", (mode) => {
    for (let seed = 0; seed < 50; seed++) {
      // Same draws for the first turn and the player's board, different ones for the rival's.
      const twin = (rivalSeed: number, secret: string) => {
        const shared = seeded(seed);
        const own = seeded(rivalSeed);
        let draws = 0;
        const setup = { mode, timerMinutes: mode === "ai" ? null : 1 } as const;
        const game = newGame(setup, () => (draws++ < 25 ? shared() : own()))
          .do("rival", { type: "choose", character: secret })
          .do("player", { type: "choose", character: "id-05" });
        return mode === "ai" ? game : game.do("player", { type: "start" });
      };
      const a = twin(1000 + seed, "id-10");
      const b = twin(2000 + seed, "id-11");
      const board = (game: Driver) => viewFor(game.state, "rival").own.cards;
      expect(board(a)).not.toEqual(board(b));

      const random = seeded(3000 + seed);
      for (let step = 0; step < 150 && a.state.phase !== "ended"; step++) {
        const [side, action] = randomMove(a.state, random);
        const guessed = action.type === "guess" ? action.character : "";
        // Only a guess at one of the two characters may tell the games apart.
        if (["id-10", "id-11"].includes(guessed)) continue;
        a.now = b.now += Math.floor(random() * 30_000);
        const [resultA, resultB] = [a.try(side, action), b.try(side, action)];
        const received = ({ state, ...rest }: typeof resultA) =>
          JSON.stringify({ ...rest, view: viewFor(state, "player") });
        if (viewFor(resultA.state, "player").phase !== "ended") {
          expect(received(resultA)).toBe(received(resultB));
        }
        a.state = resultA.state;
        b.state = resultB.state;
      }
    }
  });
});
