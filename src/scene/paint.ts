import {
  lineWidth,
  oval,
  polygon,
  pressure,
  randomFrom,
  rough,
  strokePaths,
  taper,
  type Point,
  type Random,
  type Stroke,
} from "./brush";
import { INK } from "./palette";
import { symbolPicture } from "./symbolFiles";
import { SYMBOL_PATHS, type ElementKind } from "./symbols";

/* Ink and gouache tools, ported from design/game-platform/04-painted-sky.html. */

export type Pen = CanvasRenderingContext2D;
/** A long painting that can pause between strokes. */
export type Painting = Generator<void, void, void>;

/**
 * Painted on the processor. These pictures are made once and then copied to a texture, and a
 * queue of paint jobs on the graphics card would delay the first frame of the board.
 */
export const penOf = (source: HTMLCanvasElement): Pen | null =>
  source.getContext("2d", { willReadFrequently: true });

export function canvas(width: number, height: number, draw: (pen: Pen) => void) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const pen = penOf(element);
  if (pen) draw(pen);
  return element;
}

/** Lets the browser handle input and drawing, without the wait that nested timers have. */
const frameBreak = () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });

const rest = () => new Promise<void>((resolve) => setTimeout(resolve, 12));

const CHUNK_MS = 8;

/**
 * Runs painting jobs in short chunks, so the page keeps responding. With `gentle` it also
 * leaves time between the chunks, for work behind a board that is already in use.
 */
export async function inChunks(
  jobs: readonly (() => void | Painting)[],
  signal: AbortSignal,
  { gentle = false } = {},
) {
  let started = performance.now();
  const isDue = () => performance.now() - started > CHUNK_MS;
  const pause = async () => {
    await (gentle ? rest() : frameBreak());
    started = performance.now();
  };
  for (const job of jobs) {
    if (signal.aborted) return;
    const steps = job();
    if (steps)
      while (!steps.next().done) {
        if (isDue()) await pause();
        if ((signal as { aborted: boolean }).aborted) return;
      }
    if (isDue()) await pause();
  }
}

/* ---------- Color ---------- */

type Channels = readonly [number, number, number];

function channels(color: string): Channels {
  const [r = 0, g = 0, b = 0] = color.startsWith("rgb")
    ? (color.match(/\d+/g) ?? []).map(Number)
    : [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return [r, g, b];
}

export function tinted(color: string, by: Channels): string {
  const [r, g, b] = channels(color);
  return `rgb(${Math.round(r * by[0])},${Math.round(g * by[1])},${Math.round(b * by[2])})`;
}

const SHADE: Channels = [0.76, 0.7, 0.82];

/* ---------- Lines and shapes ---------- */

const strokesOf = (shape: string | readonly Stroke[]) =>
  typeof shape === "string" ? strokePaths(shape) : shape;

export function trace(pen: Pen, shape: string | readonly Stroke[]) {
  pen.beginPath();
  for (const { points, closed } of strokesOf(shape)) {
    points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
    if (closed) pen.closePath();
  }
}

/** A brush pen line: thin on the lit side, tapered at open ends. */
export function brushLine(
  pen: Pen,
  shape: string | readonly Stroke[],
  width: number,
  color = INK,
) {
  pen.fillStyle = pen.strokeStyle = color;
  pen.lineCap = pen.lineJoin = "round";
  for (const { points, closed } of strokesOf(shape)) {
    const line = closed && points[0] ? [...points, points[0]] : points;
    const lengths = [0];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (a && b) lengths.push((lengths[i - 1] ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const total = lengths[lengths.length - 1] || 1;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (!a || !b) continue;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      let thickness = pressure(dx, dy, Math.hypot(dx, dy) || 1);
      if (!closed) thickness *= taper(((lengths[i] ?? 0) + (lengths[i - 1] ?? 0)) / 2 / total);
      pen.lineWidth = lineWidth(width) * thickness;
      pen.beginPath();
      pen.moveTo(a[0], a[1]);
      pen.lineTo(b[0], b[1]);
      pen.stroke();
    }
  }
}

interface FlatOptions {
  /** Hard shadow shapes, cut to the shape itself. */
  shadow?: string | readonly Stroke[];
  shadowColor?: string;
  shadowTint?: Channels;
  /** Width of the ink line, or 0 for none. */
  line?: number;
}

/** Flat fill, one hard shadow shape, ink on top. */
export function flat(
  pen: Pen,
  shape: string | readonly Stroke[],
  fill: string,
  { shadow, shadowColor, shadowTint = SHADE, line = 3.4 }: FlatOptions = {},
) {
  const strokes = strokesOf(shape);
  trace(pen, strokes);
  pen.fillStyle = fill;
  pen.fill();
  if (shadow) {
    pen.save();
    pen.clip();
    pen.fillStyle = shadowColor ?? tinted(fill, shadowTint);
    trace(pen, shadow);
    pen.fill();
    pen.restore();
  }
  if (line) brushLine(pen, strokes, line);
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
  const picture = symbolPicture(kind, color);
  if (picture) {
    pen.imageSmoothingQuality = "high";
    pen.drawImage(picture, 0, 0, 100, 100);
  } else {
    pen.fillStyle = color;
    pen.fill(new Path2D(SYMBOL_PATHS[kind]), "evenodd");
  }
  pen.restore();
}

/** Dry brush: a bundle of broken bristle lines. */
export function dryStroke(
  pen: Pen,
  from: Point,
  to: Point,
  width: number,
  color: string,
  alpha: number,
  seed: number,
  bend = 0,
) {
  const random = randomFrom(seed);
  const bristles = Math.max(5, Math.round(width / 3.2));
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy) || 1;
  pen.save();
  pen.strokeStyle = color;
  pen.lineCap = "round";
  for (let i = 0; i < bristles; i++) {
    const across = (i / (bristles - 1) - 0.5) * width;
    const start = random() * 0.1;
    const end = 1 - random() * 0.16;
    const lift = bend * (1 + random() * 0.1);
    pen.globalAlpha = alpha * (0.55 + random() * 0.45);
    pen.lineWidth = (width / bristles) * (1.1 + random() * 0.9);
    pen.beginPath();
    let drawing = false;
    for (let k = 0; k <= 18; k++) {
      const u = start + ((end - start) * k) / 18;
      const side = across + lift * Math.sin(u * Math.PI);
      const x = from[0] + dx * u - (dy / length) * side;
      const y = from[1] + dy * u + (dx / length) * side;
      if (random() < 0.05) drawing = false;
      if (drawing) pen.lineTo(x, y);
      else pen.moveTo(x, y);
      drawing = true;
    }
    pen.stroke();
  }
  pen.restore();
}

export interface WashOptions {
  alpha?: number;
  tint?: Channels;
  step?: number;
  amount?: number;
  rim?: number;
  blooms?: number;
}

/**
 * Watercolor wash: thin layers with wandering edges, a darker rim where the pigment dried,
 * and blooms inside. Returns the edge that was painted.
 */
export function wash(
  pen: Pen,
  points: readonly Point[],
  color: string,
  seed: number,
  {
    alpha = 1,
    tint = [0.8, 0.8, 0.82],
    step = 34,
    amount = 14,
    rim = 7,
    blooms = 12,
  }: WashOptions = {},
): Stroke[] {
  const random = randomFrom(seed);
  const dark = tinted(color, tint);
  pen.save();
  pen.fillStyle = color;
  [0.8, 0.5, 0.4].forEach((share, i) => {
    pen.globalAlpha = share * alpha;
    trace(pen, rough(points, amount * (1 + i * 0.5), seed + i, step));
    pen.fill();
  });
  const edge = rough(points, amount, seed, step);
  trace(pen, edge);
  pen.clip();
  pen.globalAlpha = 0.3 * alpha;
  pen.strokeStyle = dark;
  pen.lineWidth = rim;
  pen.stroke();
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  for (let i = 0; i < blooms; i++) {
    const x = left + random() * width;
    const y = top + random() * height;
    const radius = (0.08 + random() * 0.2) * Math.max(width, height);
    const bloom = pen.createRadialGradient(x, y, radius * 0.2, x, y, radius);
    const pigment = i % 3 ? dark : "rgb(255,250,232)";
    bloom.addColorStop(0, pigment);
    bloom.addColorStop(0.82, pigment);
    bloom.addColorStop(1, "rgba(255,255,255,0)");
    pen.globalAlpha = (i % 3 ? 0.09 : 0.13) * alpha;
    pen.fillStyle = bloom;
    pen.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  pen.restore();
  return edge;
}

/** A wash that reaches over all four edges of a rectangle. */
export function washArea(
  pen: Pen,
  width: number,
  height: number,
  color: string,
  seed: number,
  options?: WashOptions,
) {
  wash(
    pen,
    [
      [-10, -10],
      [width + 10, -10],
      [width + 10, height + 10],
      [-10, height + 10],
    ],
    color,
    seed,
    options,
  );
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

export { oval, polygon, randomFrom, rough };
export type { Point, Random, Stroke };
