import { type Character, drawCharacters } from "@whox-that/core/characters";
import { type Action, CHARACTER_COUNT, type GameState, type Side, viewFor } from "@whox-that/core/game";
import {
  askRival,
  createScriptedRival,
  type Rival,
  type RivalMove,
  type RivalResult,
} from "@whox-that/core/rival";
import type { Language } from "@whox-that/core/shared";
import type { AiCall } from "../src/ai";
import type { Seat } from "./seat";
import { act, contextOf, mustAct, startGame } from "./table";

/** The server also tries again twice before it asks the player what to do. */
const TRIES = 3;

export interface GameResult {
  readonly number: number;
  readonly language: Language;
  /** Their characters. */
  readonly person: string;
  readonly ai: string;
  /** Null if the game didn't end. */
  readonly winner: "ai" | "person" | "draw" | null;
  /** How it ended. The first two are of the evals: the run stopped, or the AI failed too many times. */
  readonly reason: "stopped" | "failed" | NonNullable<GameState["result"]>["reason"];
  readonly turns: number;
  /** Times that the AI lowered the card of the person's character. */
  readonly loweredByMistake: number;
  /**
   * Answers that the AI thinks were wrong. The scripted rival follows our facts, so it should be 0.
   * Null if this last check didn't run or failed.
   */
  readonly markedAnswers: number | null;
  /** Each reply that the game couldn't use: a cause of `askRival` or a rule. */
  readonly failures: readonly string[];
  readonly calls: readonly AiCall[];
  readonly history: GameState["history"];
}

/** Repeatable numbers for each game, so two runs play with the same characters. */
function createRandom(seed: number) {
  let state = seed;
  const random = () => (state = (state * 48_271) % 2_147_483_647) / 2_147_483_647;
  // The first ones are small for small seeds.
  for (let i = 0; i < 5; i++) random();
  return random;
}

const causeOf = (failed: Extract<RivalResult<unknown>, { ok: false }>) =>
  "cause" in failed ? failed.cause : failed.reason;

/** What a side does with its turn, for the rules. */
function actionsFor(move: Exclude<RivalMove, { type: "notAnAnswer" }>, state: GameState, side: Side): Action[] {
  if (move.type !== "cards") return [move];
  const { positions, down } = state.sides[side];
  const cards = positions.flatMap((id, position): Action[] => {
    const isDown = move.lower.includes(id);
    if (!isDown && !move.raise.includes(id)) return [];
    return down[position] === isDown ? [] : [{ type: "setCard", position, down: isDown }];
  });
  return [
    ...(state.phase === "reviewing" ? [{ type: "accept" } as const] : []),
    ...cards,
    move.guess === null ? { type: "endTurn" } : { type: "guess", character: move.guess },
  ];
}

/** The scripted rival plays the person's side. */
async function movePerson(person: Rival, state: GameState, characters: readonly Character[], language: Language) {
  const context = contextOf(state, "player", characters, language);
  if (state.phase === "answering") {
    const reply = await askRival(person, "answer", context);
    if (!reply.ok) throw new Error(`The scripted rival can't answer: ${causeOf(reply)}`);
    // A person says that they don't know when they don't get the question.
    const { value } = reply;
    const isText = value.type === "answer" || value.type === "askToClarify";
    return mustAct(state, "player", isText ? value : { type: "dontKnow" });
  }
  const move = await askRival(person, "playTurn", context);
  if (!move.ok) throw new Error(`The scripted rival can't play: ${causeOf(move)}`);
  if (move.value.type === "notAnAnswer") return mustAct(state, "player", { type: "endTurn" });
  return mustAct(state, "player", ...actionsFor(move.value, state, "player"));
}

export async function playGame(
  { number, language, pool }: { number: number; language: Language; pool: readonly Character[] },
  seat: Seat,
): Promise<GameResult> {
  const random = createRandom(number);
  const characters = drawCharacters(pool, CHARACTER_COUNT, random);
  const pick = () => characters[Math.floor(random() * CHARACTER_COUNT)]!;
  const chosen = { player: pick(), rival: pick() };
  const { rival: ai, calls } = seat;
  const person = createScriptedRival({ random, wait: () => Promise.resolve() });
  const failures: string[] = [];
  let loweredByMistake = 0;
  let markedAnswers: number | null = null;
  let state = startGame(characters, chosen, random);
  /** Without the last message of the person, because the AI can say that it isn't valid. */
  let before = state;

  const contextOfAi = () => ({ ...contextOf(state, "rival", characters, language), signal: seat.signal });

  /** One try. Returns a string if the game can't use the reply. */
  async function moveAi(): Promise<GameState | string> {
    const context = contextOfAi();
    if (state.phase === "answering") {
      const reply = await askRival(ai, "answer", context);
      if (!reply.ok) return causeOf(reply);
      if (reply.value.type === "invalidMessage") return act(before, "player", reply.value);
      return act(state, "rival", reply.value.type === "dontKnow" ? { type: "dontKnow" } : reply.value);
    }
    const move = await askRival(ai, "playTurn", context);
    if (!move.ok) return causeOf(move);
    if (move.value.type === "notAnAnswer") return act(before, "player", { type: move.value.as });
    return act(state, "rival", ...actionsFor(move.value, state, "rival"));
  }

  const isDown = ({ sides }: GameState) => sides.rival.down[sides.rival.positions.indexOf(chosen.player.id)];

  /** Returns why the AI can't go on, or null if it has played. */
  async function playAi() {
    for (let i = 0; i < TRIES; i++) {
      const next = await moveAi();
      if (typeof next !== "string") {
        if (isDown(next) && !isDown(state)) loweredByMistake += 1;
        before = state = next;
        return null;
      }
      if (seat.isStopped) return "stopped";
      failures.push(next);
    }
    return "failed";
  }

  async function play(): Promise<GameResult["reason"]> {
    while (state.result === null) {
      if (viewFor(state, "player").toAct === "player") {
        before = state;
        state = await movePerson(person, state, characters, language);
        continue;
      }
      const problem = await playAi();
      if (problem) return problem;
    }
    const marked = await askRival(ai, "findMismatches", contextOfAi());
    if (marked.ok) markedAnswers = marked.value.length;
    else if (!seat.isStopped) failures.push(causeOf(marked));
    return state.result.reason;
  }

  const reason = await play().catch((error: unknown) => {
    // Something unexpected here must not lose the other results, which are already paid.
    failures.push((error as Error).message);
    return "failed" as const;
  });
  const winners = { player: "person", rival: "ai" } as const;
  return {
    number,
    language,
    person: chosen.player.name,
    ai: chosen.rival.name,
    winner: state.result && (state.result.winner === null ? "draw" : winners[state.result.winner]),
    reason,
    turns: state.turnNumber,
    loweredByMistake,
    markedAnswers,
    failures,
    calls,
    history: state.history,
  };
}
