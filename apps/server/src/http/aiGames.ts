import type { Person } from "../players";
import { type Counter, type Limits, networkHash } from "./limits";

/** Each day, by the day in UTC. */
const OF_AN_ACCOUNT = 3;
/** Only once. For more, they have to sign in. */
const OF_A_GUEST = 1;
/** Each day, for all the guests together, because anybody can be a new guest by deleting their cookies. */
const OF_A_NETWORK = 5;

/** In seconds. */
const DAY = 24 * 60 * 60;
/** Its day, and enough after it to give back a game that started then. */
const DAILY = 2 * DAY;
/** As the cookie of a guest. */
const TRIAL = 30 * DAY;

export interface AiGamesOptions {
  readonly limits: Limits;
  readonly networksKey: Buffer;
  readonly now: () => number;
}

/** How many games against the AI each person can start. The money of the AI has its own limit. */
export function createAiGames({ limits, networksKey, now }: AiGamesOptions) {
  /** Where a game that starts now counts. The names have the day, so it is given back to the same one. */
  function countersOf(person: Person | null, address: string | undefined): Counter[] {
    const today = new Date(now()).toISOString().slice(0, 10);
    if (person?.account) return [{ name: `ai:day:${today}:${person.id}`, max: OF_AN_ACCOUNT, seconds: DAILY }];
    const network = networkHash(networksKey, address);
    const ofNetwork = { name: `ai:trials:${today}:${network}`, max: OF_A_NETWORK, seconds: DAILY };
    // Somebody new hasn't used theirs.
    return person ? [{ name: `ai:trial:${person.id}`, max: OF_A_GUEST, seconds: TRIAL }, ofNetwork] : [ofNetwork];
  }

  return {
    /** Counts a new game, and returns the names of its counters. Null if this person has none left. */
    async take(person: Person, address: string | undefined): Promise<readonly string[] | null> {
      const counters = countersOf(person, address);
      return (await limits.take(...counters)) ? counters.map(({ name }) => name) : null;
    },

    /** How many games this person can start now. Null is somebody new. */
    async left(person: Person | null, address: string | undefined): Promise<number> {
      const most = person?.account ? OF_AN_ACCOUNT : OF_A_GUEST;
      const left = await Promise.all(
        countersOf(person, address).map(async ({ name, max }) => max - (await limits.used(name))),
      );
      return Math.max(0, Math.min(most, ...left));
    },
  };
}
