import type { AiBudget } from "../games";
import type { Client } from "./connection";

/** Long after its day, in case somebody wants to look at it. */
const SECONDS = 3 * 24 * 60 * 60;

/**
 * ARGV has the reserve, the limit and the seconds. It is one script, so two servers can't take the last money at
 * the same time, and the total can't stay without an end. It returns if there is a reserve, and the total.
 */
const RESERVE = `
local total = tonumber(redis.call("GET", KEYS[1]) or 0)
if total + tonumber(ARGV[1]) > tonumber(ARGV[2]) then return {0, total} end
total = redis.call("INCRBY", KEYS[1], ARGV[1])
redis.call("EXPIRE", KEYS[1], ARGV[3])
return {1, total}`;

/**
 * ARGV has the cost, its difference with the reserve, which is usually below zero, and the seconds. If Redis has
 * lost the total, the reserve isn't there either, so it adds the whole cost.
 */
const SETTLE = `
local isThere = redis.call("EXISTS", KEYS[1]) == 1
redis.call("INCRBY", KEYS[1], isThere and ARGV[2] or ARGV[1])
redis.call("EXPIRE", KEYS[1], ARGV[3])`;

/** What the AI costs in all the servers, by the day in UTC. */
export function createBudget(redis: Client, now: () => number): AiBudget {
  const key = () => `ai:spent:${new Date(now()).toISOString().slice(0, 10)}`;

  return {
    spent: async () => Number(await redis.get(key())),

    async reserve(most, limit) {
      // The try can end on the next day.
      const keys = [key()];
      const reply = await redis.eval(RESERVE, { keys, arguments: [most, limit, SECONDS].map(String) });
      const [isDone, total] = reply as [number, number];
      if (isDone !== 1) return { total, reserve: null };
      return {
        total,
        reserve: {
          // Never again after a failure: Redis could have done it, and the total would be too low.
          settle: async (cost) => {
            await redis.eval(SETTLE, { keys, arguments: [cost, cost - most, SECONDS].map(String) });
          },
        },
      };
    },
  };
}
