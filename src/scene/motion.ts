export const FALL_MS = 620;
export const RISE_MS = 480;
/** Share of the fall at which the card touches the board. */
export const IMPACT = 0.62;
export const CAMERA_MS = 1300;
export const GROW_MS = 150;
export const EFFECT_MS = 820;
/** Parts of the painting that are ready after the board fade in. */
export const FADE_MS = 700;

export const smooth = (u: number) => u * u * (3 - 2 * u);

/** Speeds up like a falling door, lands at IMPACT and bounces once. */
export function fall(u: number): number {
  if (u < IMPACT) return (u / IMPACT) ** 2;
  return 1 - 0.08 * Math.sin(((u - IMPACT) / (1 - IMPACT)) * Math.PI);
}

export interface Tween {
  from: number;
  to: number;
  start: number;
  duration: number;
  ease: (u: number) => number;
}

export const still = (value: number): Tween => ({
  from: value,
  to: value,
  start: 0,
  duration: 0,
  ease: smooth,
});

export function progress(tween: Tween, now: number): number {
  if (tween.duration <= 0) return 1;
  return Math.min(1, Math.max(0, (now - tween.start) / tween.duration));
}

export function valueAt(tween: Tween, now: number): number {
  const u = progress(tween, now);
  return u >= 1 ? tween.to : tween.from + (tween.to - tween.from) * tween.ease(u);
}
