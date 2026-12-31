import { expect } from "vitest";
import {
  type Action,
  type ActionResult,
  applyAction,
  createGame,
  type GameEvent,
  type GameSetup,
  type GameState,
  type Rejection,
  type Side,
} from "./index";

export const IDS = Array.from({ length: 24 }, (_, i) => `id-${String(i).padStart(2, "0")}`);

/** Character n is called "Namen", except for three with telling names. */
export const NAMES: Record<string, string[]> = Object.fromEntries(
  IDS.map((id, i) => [id, [`Name${i}`]]),
);
NAMES["id-00"] = ["Katara"];
NAMES["id-01"] = ["José Ñandú", "Pepe"];
NAMES["id-02"] = ["Ty Lee"];

/** Small seeded generator (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const other = (side: Side): Side => (side === "player" ? "rival" : "player");

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

/** Drives a game through the public API, on frozen states so any mutation throws. */
export class Driver {
  now = 1_000;
  events: readonly GameEvent[] = [];
  state: GameState;

  constructor(state: GameState) {
    this.state = deepFreeze(state);
  }

  try(side: Side, action: Action): ActionResult {
    return deepFreeze(applyAction(this.state, side, action, { now: this.now }));
  }

  do(side: Side, action: Action): this {
    const result = this.try(side, action);
    if (!result.ok) {
      throw new Error(`${side} ${action.type} rejected: ${result.rejection.code}`);
    }
    this.state = result.state;
    this.events = result.events;
    return this;
  }

  /** Expects a rejection that leaves the state unchanged. */
  rejects(side: Side, action: Action, rejection: Rejection["code"] | Rejection): this {
    const before = JSON.stringify(this.state);
    const result = this.try(side, action);
    expect(result).toEqual({
      ok: false,
      state: this.state,
      rejection: typeof rejection === "string" ? { code: rejection } : rejection,
    });
    expect(JSON.stringify(result.state)).toBe(before);
    return this;
  }

  /** The current side asks: with a text against the AI, and with a code to another person. */
  ask(): this {
    const { turn, mode } = this.state;
    return this.do(turn, mode === "ai" ? { type: "ask", text: "Long hair?" } : { type: "askReady", question: "traits:long-hair" });
  }

  /** The other side says yes, in the same way. */
  answer(): this {
    const { turn, mode } = this.state;
    return this.do(other(turn), mode === "ai" ? { type: "answer", text: "Yes" } : { type: "answerReady", answer: "yes" });
  }

  /** The current side asks and gets an answer. Then it is time to lower cards. */
  round(): this {
    this.ask().answer();
    return this.state.mode === "ai" ? this.do(this.state.turn, { type: "accept" }) : this;
  }

  /** A full turn, optionally lowering the card at a position. */
  playTurn(lower?: number): this {
    const asker = this.state.turn;
    this.round();
    if (lower !== undefined) this.do(asker, { type: "setCard", position: lower, down: true });
    return this.do(asker, { type: "endTurn" });
  }
}

export const newGame = (setup: Partial<GameSetup> = {}, random = seeded(1)): Driver =>
  new Driver(createGame({ characters: IDS, names: NAMES, mode: "human", ...setup }, random));

/** A game past choosing, with the player's turn first. */
export function started(
  setup: Partial<GameSetup> = {},
  secrets: Record<Side, string> = { player: "id-05", rival: "id-00" },
): Driver {
  // A low first draw makes the player start; the test for the first turn relies on neither side.
  const rest = seeded(7);
  for (const first of [0, 0.99]) {
    let used = false;
    const game = newGame(setup, () => {
      if (used) return rest();
      used = true;
      return first;
    });
    if (game.state.firstTurn !== "player") continue;
    game
      .do("player", { type: "choose", character: secrets.player })
      .do("rival", { type: "choose", character: secrets.rival });
    return game.state.mode === "ai" ? game : game.do("player", { type: "start" });
  }
  throw new Error("The first random draw should decide the first turn");
}
