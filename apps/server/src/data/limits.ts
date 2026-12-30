import type { Limits } from "../http";
import type { Client } from "./connection";

/**
 * ARGV has the maximum and the seconds of each key. It is one script, so two servers can't take the last one
 * at the same time, and a count can't stay without an end.
 */
const TAKE = `
for i, key in ipairs(KEYS) do
  if tonumber(redis.call("GET", key) or 0) >= tonumber(ARGV[2 * i - 1]) then return 0 end
end
for i, key in ipairs(KEYS) do
  if redis.call("INCR", key) == 1 then redis.call("EXPIRE", key, ARGV[2 * i]) end
end
return 1`;

/** Without the check, a count that is gone would come back below zero, and without an end. */
const GIVE_BACK = `
for _, key in ipairs(KEYS) do
  if tonumber(redis.call("GET", key) or 0) > 0 then redis.call("DECR", key) end
end`;

const keyOf = (name: string) => `limit:${name}`;

export const createLimits = (redis: Client): Limits => ({
  async take(...counters) {
    const isDone = await redis.eval(TAKE, {
      keys: counters.map(({ name }) => keyOf(name)),
      arguments: counters.flatMap(({ max, seconds }) => [String(max), String(seconds)]),
    });
    return isDone === 1;
  },

  used: async (name) => Number(await redis.get(keyOf(name))),

  async giveBack(names) {
    await redis.eval(GIVE_BACK, { keys: names.map(keyOf) });
  },
});
