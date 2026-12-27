/**
 * Geometry of the brush drawings, ported from design/game-platform/04-painted-sky.html.
 * Nothing here needs a canvas.
 */
export type Point = readonly [x: number, y: number];

export interface Stroke {
  points: readonly Point[];
  closed: boolean;
}

export type Random = () => number;

/** Same seed, same picture. The generator of the design file, so its drawings stay the same. */
export function randomFrom(seed: number): Random {
  let state = Math.abs(Math.trunc(seed)) || 1;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** Line widths of the design are drawn at this scale. */
const LINE_SCALE = 0.66;

/** Reads absolute M, L, C, Q and Z commands and samples the curves. */
export function strokePaths(path: string): Stroke[] {
  const tokens = path.match(/[MLCQZ]|-?\d*\.?\d+/g) ?? [];
  const strokes: { points: Point[]; closed: boolean }[] = [];
  let points: Point[] = [];
  let at = 0;
  let command = "";
  let x = 0;
  let y = 0;
  const next = () => Number(tokens[at++]);
  while (at < tokens.length) {
    if (/[MLCQZ]/.test(tokens[at] ?? "")) command = tokens[at++] ?? "";
    if (command === "Z") {
      const last = strokes[strokes.length - 1];
      if (last) last.closed = true;
      continue;
    }
    if (command === "M") {
      x = next();
      y = next();
      points = [[x, y]];
      strokes.push({ points, closed: false });
      command = "L";
      continue;
    }
    if (command === "L") {
      x = next();
      y = next();
      points.push([x, y]);
      continue;
    }
    const cubic = command === "C";
    const ax = next();
    const ay = next();
    const bx = cubic ? next() : 0;
    const by = cubic ? next() : 0;
    const ex = next();
    const ey = next();
    const length = Math.hypot(ex - x, ey - y) + Math.hypot(ax - x, ay - y);
    const steps = Math.max(5, Math.min(26, Math.round(length / 5)));
    for (let s = 1; s <= steps; s++) {
      const u = s / steps;
      const v = 1 - u;
      points.push(
        cubic
          ? [
              v * v * v * x + 3 * v * v * u * ax + 3 * v * u * u * bx + u * u * u * ex,
              v * v * v * y + 3 * v * v * u * ay + 3 * v * u * u * by + u * u * u * ey,
            ]
          : [
              v * v * x + 2 * v * u * ax + u * u * ex,
              v * v * y + 2 * v * u * ay + u * u * ey,
            ],
      );
    }
    x = ex;
    y = ey;
  }
  return strokes;
}

/** Thicker on the lower right and thin on the lit side. */
export const pressure = (dx: number, dy: number, length: number) =>
  0.66 + 0.62 * Math.abs((-dy * 0.5 + dx * 0.87) / length);

/** Open ends taper. */
export const taper = (along: number) =>
  0.28 + 0.95 * Math.sin(Math.PI * Math.min(1, Math.max(0, along))) ** 0.6;

export const lineWidth = (width: number) => width * LINE_SCALE;

/** The edges of a brush line: one shape for an open stroke, two rings for a closed one. */
export function brushOutline(stroke: Stroke, width: number): Point[][] {
  const points = stroke.points.filter((point, i) => {
    const before = stroke.points[i - 1] ?? (stroke.closed ? stroke.points.at(-1) : undefined);
    return !before || Math.hypot(point[0] - before[0], point[1] - before[1]) > 1e-6;
  });
  const count = points.length;
  if (count < 2) return [];
  const lengths = [0];
  for (let i = 1; i < count; i++) {
    const [a, b] = [points[i - 1], points[i]];
    lengths.push((lengths[i - 1] ?? 0) + (a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0));
  }
  const total = lengths[count - 1] ?? 1;
  const left: Point[] = [];
  const right: Point[] = [];
  points.forEach((point, i) => {
    const before = points[i - 1] ?? (stroke.closed ? points[count - 1] : undefined) ?? point;
    const after = points[i + 1] ?? (stroke.closed ? points[0] : undefined) ?? point;
    const dx = after[0] - before[0];
    const dy = after[1] - before[1];
    const length = Math.hypot(dx, dy) || 1;
    const thickness = pressure(dx, dy, length) * (stroke.closed ? 1 : taper((lengths[i] ?? 0) / total));
    const half = (lineWidth(width) * thickness) / 2;
    left.push([point[0] - (dy / length) * half, point[1] + (dx / length) * half]);
    right.push([point[0] + (dy / length) * half, point[1] - (dx / length) * half]);
  });
  return stroke.closed ? [left, right.reverse()] : [[...left, ...right.reverse()]];
}

export function oval(cx: number, cy: number, rx: number, ry = rx, count = 26): Stroke[] {
  const points = Array.from({ length: count }, (_, i): Point => {
    const angle = (i / count) * Math.PI * 2;
    return [cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry];
  });
  return [{ points, closed: true }];
}

export const polygon = (points: readonly Point[]): Stroke[] => [{ points, closed: true }];

/** The same shape with an unsteady edge. */
export function rough(points: readonly Point[], amount: number, seed: number, step = 24): Stroke[] {
  const random = randomFrom(seed);
  const out: Point[] = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length] ?? a;
    const count = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < count; k++)
      out.push([
        a[0] + ((b[0] - a[0]) * k) / count + (random() - 0.5) * amount,
        a[1] + ((b[1] - a[1]) * k) / count + (random() - 0.5) * amount,
      ]);
  });
  return polygon(out);
}
