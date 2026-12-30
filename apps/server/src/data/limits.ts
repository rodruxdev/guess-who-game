import type { Limits } from "../http";
import type { Client } from "./connection";

/** Without the second step, the count would never end. So both are one script. */
const TAKE = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
return count`;

export const createLimits = (redis: Client): Limits => ({
  async take(name, max, seconds) {
    const count = await redis.eval(TAKE, { keys: [`limit:${name}`], arguments: [String(seconds)] });
    return Number(count) <= max;
  },
});
