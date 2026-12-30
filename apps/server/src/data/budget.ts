import type { AiBudget } from "../games";
import type { Client } from "./connection";

/** Long after its day, in case somebody wants to look at it. */
const SECONDS = 3 * 24 * 60 * 60;

/** Without the second step, the count would never end. So both are one script. */
const SPEND = `
redis.call("INCRBY", KEYS[1], ARGV[1])
redis.call("EXPIRE", KEYS[1], ARGV[2])`;

/** What the AI costs in all the servers, by the day in UTC. */
export function createBudget(redis: Client, now: () => number): AiBudget {
  /** What Redis didn't save. It goes with the next cost, because OpenAI charges it anyway. */
  let missing = 0;
  const key = () => `ai:spent:${new Date(now()).toISOString().slice(0, 10)}`;

  async function spend(amount: number): Promise<void> {
    const total = amount + missing;
    missing = 0;
    try {
      await redis.eval(SPEND, { keys: [key()], arguments: [String(total), String(SECONDS)] });
    } catch (error) {
      missing += total;
      throw error;
    }
  }

  return {
    async spent() {
      if (missing > 0) await spend(0);
      return Number(await redis.get(key()));
    },
    spend,
  };
}
