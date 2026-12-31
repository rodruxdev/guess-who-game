import { GAME_FORMAT, type Game, type GameStore, type GameWork } from "../games";
import type { Client, Log } from "./connection";
import { createSaved } from "./saved";

export function createGameStore(redis: Client, listening: Client, log: Log): GameStore {
  const { create, save, handOver, ...others } = createSaved<Game, GameWork>({
    redis,
    listening,
    log,
    type: "game",
    format: GAME_FORMAT,
  });
  return {
    ...others,
    create: (game, previous, plan) => create(game.id, game, game.personId, previous, plan),
    save: (game, plan) => save(game.id, game, [game.personId], plan),
    handOver: (game, plan, change) => handOver(game.id, game, [game.personId], plan, change),
  };
}
