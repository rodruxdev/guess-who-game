import { type Character, namesFor } from "@whox-that/core/characters";
import { type Action, applyAction, createGame, type GameState, type Side, viewFor } from "@whox-that/core/game";
import type { RivalContext } from "@whox-that/core/rival";
import type { Language } from "@whox-that/core/shared";

/** One rule broken stops everything: a string with its code. */
export function act(state: GameState, side: Side, ...actions: readonly Action[]): GameState | string {
  let current = state;
  for (const action of actions) {
    const result = applyAction(current, side, action, { now: 0 });
    if (!result.ok) return result.rejection.code;
    current = result.state;
  }
  return current;
}

/** For what can only fail because of a mistake in the evals. */
export function mustAct(...move: Parameters<typeof act>): GameState {
  const state = act(...move);
  if (typeof state === "string") throw new Error(`The rules don't accept ${move[2]?.type}: ${state}`);
  return state;
}

/** A game that starts when both characters are chosen. The AI is the rival, as in the server. */
export function startGame(
  characters: readonly Character[],
  chosen: Readonly<Record<Side, Character>>,
  random: () => number,
) {
  const ids = characters.map(({ id }) => id);
  const game = createGame({ characters: ids, names: namesFor(characters), mode: "ai" }, random);
  const waiting = mustAct(game, "player", { type: "choose", character: chosen.player.id });
  return mustAct(waiting, "rival", { type: "choose", character: chosen.rival.id });
}

export const contextOf = (
  state: GameState,
  side: Side,
  characters: readonly Character[],
  language: Language,
): RivalContext => ({ view: viewFor(state, side), characters, language, signal: new AbortController().signal });
