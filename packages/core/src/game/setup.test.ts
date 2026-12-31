import { describe, expect, it } from "vitest";
import { createGame, createRematch, type Side, viewFor } from "./index";
import { Driver, IDS, NAMES, newGame, other, seeded, started } from "./testing";

const setup = { characters: IDS, names: NAMES, mode: "human" } as const;
const start = { type: "start" } as const;

describe("creating a game", () => {
  it("gives both sides the same 24 characters in different positions, all up", () => {
    const { state } = newGame();
    const mine = viewFor(state, "player").own.cards;
    const theirs = viewFor(state, "rival").own.cards;
    const ids = (cards: typeof mine) => cards.map((card) => card.character);
    expect([...ids(mine)].sort()).toEqual(IDS);
    expect([...ids(theirs)].sort()).toEqual(IDS);
    expect(ids(mine)).not.toEqual(ids(theirs));
    expect([...mine, ...theirs].some((card) => card.down)).toBe(false);
  });

  it("picks the first turn at random", () => {
    const firsts = Array.from({ length: 200 }, (_, seed) => newGame({}, seeded(seed)).state.firstTurn);
    const players = firsts.filter((side) => side === "player").length;
    expect(players).toBeGreaterThan(60);
    expect(players).toBeLessThan(140);
  });

  it.each([
    ["23 characters", { characters: IDS.slice(1) }],
    ["a repeated character", { characters: [...IDS.slice(1), "id-05"] }],
    ["a character without a name", { names: { ...NAMES, "id-03": [] } }],
    ["a name with no letters", { names: { ...NAMES, "id-03": ["-"] } }],
    ["a timer in an AI game", { mode: "ai", timerMinutes: 1 } as const],
    ["call mode with a timer", { callMode: true, timerMinutes: 1 } as const],
    ["call mode in an AI game", { mode: "ai", callMode: true } as const],
    ["an unknown timer", { timerMinutes: 3 as 5 }],
    ["a message limit of 0", { mode: "ai", messageLimit: 0 } as const],
  ])("refuses %s", (_, change) => {
    expect(() => createGame({ ...setup, ...change }, seeded(1))).toThrow(/^Invalid game setup: /);
  });

  it("survives a trip through JSON", () => {
    const { state } = started({ timerMinutes: 1 }).playTurn(3);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});

describe("rematch", () => {
  it("alternates the first turn and starts fresh, optionally with new characters", () => {
    const game = started({ mode: "ai", messageLimit: 7 });
    const first = game.state.firstTurn;
    expect(() => createRematch(game.state, seeded(2))).toThrow("still being played");
    game.do("player", { type: "guess", character: "id-00" });

    const second = new Driver(createRematch(game.state, seeded(2)));
    expect(second.state).toMatchObject({ phase: "choosing", firstTurn: other(first), turn: other(first) });
    expect(viewFor(second.state, "player")).toMatchObject({ history: [], messageLimit: 7, result: null });
    expect(viewFor(second.state, "player").own.secret).toBeNull();

    const characters = IDS.map((id) => `new-${id}`);
    const names = Object.fromEntries(characters.map((id) => [id, [id]]));
    const recast = createRematch(game.state, seeded(2), { characters, names });
    const dealt = viewFor(recast, "player").own.cards.map((card) => card.character);
    expect([...dealt].sort()).toEqual(characters);
  });
});

describe("choosing", () => {
  const choose = (character: string) => ({ type: "choose", character }) as const;

  it("starts an AI game once both sides chose, even the same character", () => {
    const game = newGame({ mode: "ai" });
    const first = game.state.firstTurn;
    game.do("player", choose("id-04"));
    expect(game.events).toEqual([{ type: "chose", side: "player" }]);
    expect(viewFor(game.state, "rival")).toMatchObject({ phase: "choosing", toAct: null });
    game.rejects("player", start, "not_ready");
    game.do("rival", choose("id-04"));
    expect(game.events).toEqual([
      { type: "chose", side: "rival" },
      { type: "turnStarted", side: first, turnNumber: 1 },
    ]);
    for (const side of ["player", "rival"] as Side[]) {
      const view = viewFor(game.state, side);
      expect(view).toMatchObject({ phase: "asking", turn: first, toAct: first });
      expect(view.own.secret).toBe("id-04");
    }
  });

  it("waits for the start in a game between people", () => {
    const game = newGame({ timerMinutes: 1 }).rejects("player", start, "not_ready");
    const first = game.state.firstTurn;
    game.do("player", choose("id-04")).rejects("player", start, "not_ready");
    game.do("rival", choose("id-05"));
    expect(game.events).toEqual([{ type: "chose", side: "rival" }]);
    expect(viewFor(game.state, "player")).toMatchObject({
      phase: "choosing",
      toAct: null,
      turnNumber: 0,
      deadline: null,
      other: { hasChosen: true },
    });
    game.rejects("player", { type: "askReady", question: "kind:human" }, "wrong_phase");
    game.rejects("player", choose("id-06"), "already_chosen");

    game.do("rival", start);
    expect(game.events).toEqual([{ type: "turnStarted", side: first, turnNumber: 1 }]);
    expect(viewFor(game.state, "player")).toMatchObject({
      phase: "asking",
      turn: first,
      toAct: first,
      deadline: game.now + 60_000,
    });
    game.rejects("player", start, "wrong_phase");
  });

  it("rejects a second choice, an unknown character and playing too early", () => {
    newGame()
      .rejects("player", { type: "choose", character: "nobody" }, "unknown_character")
      .do("player", { type: "choose", character: "id-04" })
      .rejects("player", { type: "choose", character: "id-05" }, "already_chosen")
      .rejects("player", { type: "askReady", question: "kind:human" }, "wrong_phase")
      .rejects("player", { type: "guess", character: "id-05" }, "wrong_phase");
    started().rejects("player", { type: "choose", character: "id-05" }, "wrong_phase");
  });
});
