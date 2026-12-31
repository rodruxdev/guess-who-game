const MAX = 20;
const MINUTE_MS = 60_000;

/**
 * Says if one more of a kind can be sent in this minute. Each kind has its own place, so somebody who repeats one
 * request doesn't hide the others. The kinds must come from a short list of ours, or they would fill the memory.
 */
export function createSample() {
  let minute = -1;
  const counts = new Map<string, number>();
  return (kind: string): boolean => {
    // Unlike the date, nobody can move it back.
    const now = Math.floor(performance.now() / MINUTE_MS);
    if (now !== minute) counts.clear();
    minute = now;
    const count = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, count);
    return count <= MAX;
  };
}
