import { GAME_FORMAT, type Game, type GameStore, type Plan, type Work } from "../games";
import { GAMES_CHANNEL } from "./announcements";
import type { Client, Log } from "./connection";

/**
 * Its value is the version, a space and the game as JSON. Redis only reads the version, because it
 * refuses a JSON with half an emoji, and a person can send that.
 */
const gameKey = (id: string) => `game:${id}`;
/** Has the id of the last game of a person. */
const personKey = (personId: string) => `person:${personId}`;
/** A list in order of time. Each item is a type of work and a game, such as "rival:1b9d". */
const WORK_KEY = "work";

/** More than this at the same time waits for the next look. */
const MAX_WORK = 100;

/*
 * Redis runs each script as one step: nothing else happens in the middle. In both that save,
 * KEYS are the game, its person and the list of work. ARGV are the id of the game, its value, when it
 * is deleted, what must still be true, and then pairs: some work, and when it is due or "" to remove it.
 */

const WRITE = `
redis.call("SET", KEYS[1], ARGV[2], "PXAT", ARGV[3])
for i = 5, #ARGV, 2 do
  if ARGV[i + 1] == "" then redis.call("ZREM", KEYS[3], ARGV[i])
  else redis.call("ZADD", KEYS[3], ARGV[i + 1], ARGV[i]) end
end`;

/** ARGV[4] is the last game of the person, or "". */
const CREATE = `
if (redis.call("GET", KEYS[2]) or "") ~= ARGV[4] then return 0 end
${WRITE}
redis.call("SET", KEYS[2], ARGV[1], "PXAT", ARGV[3])
return 1`;

/** ARGV[4] is the version before this one. */
const SAVE = `
local saved = redis.call("GET", KEYS[1])
if not saved or string.match(saved, "^%d+") ~= ARGV[4] then return 0 end
${WRITE}
if redis.call("GET", KEYS[2]) == ARGV[1] then redis.call("PEXPIREAT", KEYS[2], ARGV[3]) end
redis.call("PUBLISH", "${GAMES_CHANNEL}", ARGV[1])
return 1`;

/** ARGV are now, until when the work is taken, and how much. The work of a deleted game is removed. */
const TAKE_WORK = `
local taken = {}
for _, work in ipairs(redis.call("ZRANGE", KEYS[1], "-inf", ARGV[1], "BYSCORE", "LIMIT", 0, ARGV[3])) do
  if redis.call("EXISTS", "${gameKey("")}" .. string.match(work, ":(.*)")) == 1 then
    redis.call("ZADD", KEYS[1], ARGV[2], work)
    table.insert(taken, work)
  else redis.call("ZREM", KEYS[1], work) end
end
return taken`;

const nameOf = ({ type, gameId }: Work) => `${type}:${gameId}`;
function workNamed(name: string): Work {
  const [type, gameId] = name.split(":") as [Work["type"], string];
  return { type, gameId };
}

/** Null if it was saved in another format, or if it isn't a game at all. */
function parse(value: string): Game | null {
  try {
    const { format, ...game } = JSON.parse(value.slice(value.indexOf(" ") + 1)) as Game & { format: number };
    return format === GAME_FORMAT ? game : null;
  } catch {
    return null;
  }
}

export function createGameStore(redis: Client, log: Log): GameStore {
  async function run(script: string, game: Game, condition: string, { deleteAt, work }: Plan) {
    const pairs = Object.entries(work).flatMap(([type, due]) => [
      nameOf({ type: type as Work["type"], gameId: game.id }),
      due === null ? "" : String(due),
    ]);
    const value = `${game.version} ${JSON.stringify({ format: GAME_FORMAT, ...game })}`;
    const isSaved = await redis.eval(script, {
      keys: [gameKey(game.id), personKey(game.personId), WORK_KEY],
      arguments: [game.id, value, String(deleteAt), condition, ...pairs],
    });
    return isSaved === 1;
  }

  return {
    async load(id) {
      const value = await redis.get(gameKey(id));
      if (value === null) return null;
      const game = parse(value);
      if (game) return game;
      await redis.del(gameKey(id));
      log.error({ reason: "game_not_readable" }, "A saved game was deleted");
      return null;
    },
    lastGameOf: (personId) => redis.get(personKey(personId)),
    create: (game, previousId, plan) => run(CREATE, game, previousId ?? "", plan),
    save: (game, plan) => run(SAVE, game, String(game.version - 1), plan),
    async takeWork(now, until) {
      const taken = await redis.eval(TAKE_WORK, {
        keys: [WORK_KEY],
        arguments: [String(now), String(until), String(MAX_WORK)],
      });
      return (taken as string[]).map(workNamed);
    },
    async moveWork(work, due) {
      await redis.zAdd(WORK_KEY, { value: nameOf(work), score: due }, { condition: "XX" });
    },
  };
}
