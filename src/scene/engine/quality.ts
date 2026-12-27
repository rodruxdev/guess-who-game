import type { SceneQuality } from "../types";

const MAX_PIXEL_RATIO = 2;

/** Whether the browser can draw the scene. The test context is given back right away. */
export function hasWebGL(): boolean {
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

/** Picked once, before the scene starts, so nothing changes during a game. */
export function chooseQuality(): SceneQuality {
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 4;
  return cores <= 4 || memory <= 2 ? "low" : "high";
}

/** Plain desktop screens draw at 1.5, which keeps thin ink lines calm. */
export function pixelRatio(quality: SceneQuality, device = window.devicePixelRatio || 1): number {
  const wanted = quality === "high" ? Math.max(1.5, device) : Math.min(1.5, device);
  return Math.min(MAX_PIXEL_RATIO, wanted);
}
