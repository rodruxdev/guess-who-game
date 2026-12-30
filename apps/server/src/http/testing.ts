import type { Limits } from "./index";

/** Counts as Redis does, but forever. */
export function newLimits() {
  const counts = new Map<string, number>();
  const limits: Limits = {
    take(name, max) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
      return Promise.resolve(counts.get(name)! <= max);
    },
  };
  return { counts, limits };
}
