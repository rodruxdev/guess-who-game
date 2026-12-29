import { viewFor } from "@whox-that/core/game";
import { askRival, type Rival, type RivalContext, type RivalFailure, type RivalResult } from "@whox-that/core/rival";
import { Draft } from "./draft";
import { currentState, type Game, wakeRival } from "./game";

/** Adds what the rival decided to a game. */
type Play = (draft: Draft) => Draft;

const playWith = <T>(result: RivalResult<T>, play: (draft: Draft, value: T) => Draft): RivalResult<Play> =>
  result.ok ? { ok: true, value: (draft) => play(draft, result.value) } : result;

/** Asks the rival for the next thing that the game needs from it. */
export async function askNext(
  rival: Rival,
  game: Game,
  now: number,
  signal: AbortSignal,
): Promise<RivalResult<Play>> {
  const view = viewFor(currentState(game, now), "rival");
  const context: RivalContext = { view, characters: game.characters, language: game.language, signal };
  if (view.phase === "ended") {
    return playWith(await askRival(rival, "findMismatches", context), (draft, ids) => draft.applyMismatches(ids));
  }
  if (view.phase === "answering") {
    return playWith(await askRival(rival, "answer", context), (draft, reply) => draft.applyReply(reply));
  }
  return playWith(await askRival(rival, "playTurn", context), (draft, move) => draft.applyMove(move));
}

/** The game after the rival's part, or why it can't be used. */
export function applyPlay(game: Game, play: Play, now: number): Game | RivalFailure {
  try {
    return wakeRival(play(new Draft({ ...game, rivalSince: null }, now)).result, now);
  } catch {
    // Such as naming its own character. The reason stays private.
    return "rival_broke_rule";
  }
}
