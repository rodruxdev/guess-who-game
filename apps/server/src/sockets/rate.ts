/** Says if one more fits. A refused one doesn't count. */
export type Rate = () => boolean;

/** At most `max` in the last `ms`. */
export function createRate(max: number, ms: number, now: () => number): Rate {
  let times: number[] = [];
  return () => {
    const at = now();
    times = times.filter((time) => at - time < ms);
    if (times.length === max) return false;
    times.push(at);
    return true;
  };
}

const TEXTS_MS = 10_000;
const GUESSES_MS = 30_000;

interface Person {
  readonly text: Rate;
  readonly guess: Rate;
  connections: number;
  forgetting?: NodeJS.Timeout;
}

/** The limits of each person. They stay for a while without a connection, because a new one must not reset them. */
export function createPersonRates(now: () => number) {
  const people = new Map<string, Person>();
  return {
    /** With each new connection. */
    enter(personId: string): Pick<Person, "text" | "guess"> {
      const person = people.get(personId) ?? {
        // Each one is work for the rival, and the AI costs money.
        text: createRate(10, TEXTS_MS, now),
        // So nobody tries the 24 cards.
        guess: createRate(3, GUESSES_MS, now),
        connections: 0,
      };
      clearTimeout(person.forgetting);
      person.connections++;
      people.set(personId, person);
      return person;
    },

    /** When a connection closes. */
    leave(personId: string): void {
      const person = people.get(personId);
      if (!person || --person.connections > 0) return;
      person.forgetting = setTimeout(() => people.delete(personId), GUESSES_MS).unref();
    },
  };
}
