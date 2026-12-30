import type { Limits } from "./index";

/** Counts as Redis does, but forever. */
export function newLimits() {
  const counts = new Map<string, number>();
  const countOf = (name: string) => counts.get(name) ?? 0;
  const limits: Limits = {
    take(...counters) {
      if (counters.some(({ name, max }) => countOf(name) >= max)) return Promise.resolve(false);
      for (const { name } of counters) counts.set(name, countOf(name) + 1);
      return Promise.resolve(true);
    },
    used: (name) => Promise.resolve(countOf(name)),
    giveBack(names) {
      for (const name of names) if (countOf(name) > 0) counts.set(name, countOf(name) - 1);
      return Promise.resolve();
    },
  };
  return { counts, limits };
}
