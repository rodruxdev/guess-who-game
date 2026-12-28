import { INK } from "./palette";
import { SYMBOL_PATHS, type ElementKind } from "./symbols";

export type Pen = CanvasRenderingContext2D;
export type Random = () => number;

/** Same seed, same picture. */
export function randomFrom(seed: number): Random {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function canvas(width: number, height: number, draw: (pen: Pen) => void) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const pen = element.getContext("2d");
  if (pen) draw(pen);
  return element;
}

const frameBreak = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Runs painting jobs in short chunks, so the page keeps responding. */
export async function inChunks(jobs: readonly (() => void)[], signal: AbortSignal) {
  let started = performance.now();
  for (const job of jobs) {
    if (signal.aborted) return;
    job();
    if (performance.now() - started > 8) {
      await frameBreak();
      started = performance.now();
    }
  }
}

export function symbol(
  pen: Pen,
  kind: ElementKind,
  x: number,
  y: number,
  size: number,
  color: string,
  alpha = 1,
) {
  pen.save();
  pen.globalAlpha *= alpha;
  pen.translate(x - size / 2, y - size / 2);
  pen.scale(size / 100, size / 100);
  pen.fillStyle = color;
  pen.fill(new Path2D(SYMBOL_PATHS[kind]), "evenodd");
  pen.restore();
}

/** Wide, half dry brush stroke made of a few bristle lines. */
export function dryStroke(
  pen: Pen,
  random: Random,
  from: readonly [number, number],
  to: readonly [number, number],
  width: number,
  color: string,
  alpha: number,
) {
  const bristles = Math.max(4, Math.round(width / 4));
  pen.save();
  pen.strokeStyle = color;
  pen.lineCap = "round";
  for (let i = 0; i < bristles; i++) {
    const across = ((i + 0.5) / bristles - 0.5) * width;
    const start = random() * 0.12;
    const end = 1 - random() * 0.2;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = Math.hypot(dx, dy) || 1;
    const nx = (-dy / length) * across;
    const ny = (dx / length) * across;
    pen.globalAlpha = alpha * (0.4 + random() * 0.6);
    pen.lineWidth = (width / bristles) * (0.7 + random() * 0.9);
    pen.beginPath();
    pen.moveTo(from[0] + dx * start + nx, from[1] + dy * start + ny);
    pen.quadraticCurveTo(
      from[0] + dx * 0.5 + nx,
      from[1] + dy * 0.5 + ny + (random() - 0.5) * width * 0.25,
      from[0] + dx * end + nx,
      from[1] + dy * end + ny,
    );
    pen.stroke();
  }
  pen.restore();
}

/** Closed shape with a slightly unsteady hand. */
export function handShape(
  pen: Pen,
  random: Random,
  points: readonly (readonly [number, number])[],
  wobble: number,
) {
  pen.beginPath();
  points.forEach(([x, y], i) => {
    const px = x + (random() - 0.5) * wobble;
    const py = y + (random() - 0.5) * wobble;
    if (i) pen.lineTo(px, py);
    else pen.moveTo(px, py);
  });
  pen.closePath();
}

export function outline(pen: Pen, width: number, color = INK, alpha = 1) {
  pen.save();
  pen.globalAlpha *= alpha;
  pen.strokeStyle = color;
  pen.lineWidth = width;
  pen.lineJoin = "round";
  pen.stroke();
  pen.restore();
}
