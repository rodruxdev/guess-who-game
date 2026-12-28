/** Ambient drawings change ten times a second, like the frames of a hand-drawn film. */
const INTERVAL_MS = 100;
/** Mean time between two drawings that a device should not need. */
const SLOW_MS = 170;
const CATCH_UP_MS = 16;
const FIRST_DRAWINGS = 12;

export interface Ambient {
  /** Starts or stops the clock. A stopped clock has no timer at all, and forgets its speed. */
  setActive: (active: boolean) => void;
  /** Tells that the scene has been drawn. The next change waits for it. */
  drawn: () => void;
  isSlow: () => boolean;
  /** Only the first drawings have been shown. It stays false after a pause. */
  isNew: () => boolean;
}

/** Calls back for every new drawing. It never runs ahead of a scene that draws slowly. */
export function createAmbient(onTick: (tick: number) => void): Ambient {
  let active = false;
  let tick = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last: number | null = null;
  let waiting = false;
  let mean = INTERVAL_MS;
  let shown = 0;

  const plan = (delay: number) => {
    timer = setTimeout(() => {
      timer = null;
      const now = performance.now();
      if (last !== null) mean = mean * 0.8 + Math.min(400, now - last) * 0.2;
      last = now;
      waiting = true;
      tick++;
      shown++;
      onTick(tick);
    }, delay);
  };

  return {
    setActive(next) {
      if (next === active) return;
      active = next;
      waiting = false;
      last = null;
      mean = INTERVAL_MS;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (active) plan(INTERVAL_MS);
    },
    drawn() {
      if (!active || !waiting || timer !== null) return;
      waiting = false;
      const passed = last === null ? 0 : performance.now() - last;
      plan(Math.max(CATCH_UP_MS, INTERVAL_MS - passed));
    },
    isSlow: () => mean > SLOW_MS,
    isNew: () => shown <= FIRST_DRAWINGS,
  };
}
