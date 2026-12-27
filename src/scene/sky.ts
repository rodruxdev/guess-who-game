import { oval, randomFrom, rough, type Point } from "./brush";
import { brushLine, canvas, dryStroke, penOf, tinted, trace, wash, type Painting, type Pen } from "./paint";
import { MIST } from "./palette";

/**
 * Late afternoon in the mountains, ported from design/game-platform/04-painted-sky.html.
 * Every sheet is square and 1600 units wide.
 */
const UNITS = 1600;

export interface SkySheet {
  /** How far it slides against the others. The farthest sheet never moves. */
  depth: number;
  /** Share of the full texture size. Soft sheets need less. */
  detail: number;
  paint: (pen: Pen) => Painting;
}

function* paintAir(pen: Pen): Painting {
  const air = pen.createLinearGradient(0, 0, 0, UNITS);
  for (const [at, color] of [
    [0, "#83a3a5"],
    [0.14, "#a9bcb2"],
    [0.28, "#dcd3ae"],
    [0.42, "#f0d49c"],
    [0.56, "#f0c48c"],
    [0.7, MIST],
    [1, MIST],
  ] as const)
    air.addColorStop(at, color);
  pen.fillStyle = air;
  pen.fillRect(0, 0, UNITS, UNITS);
  const random = randomFrom(12);
  const strokes = ["#fff4d8", "#6f9296", "#e8c48c"];
  for (let i = 0; i < 26; i++) {
    const y = random() * UNITS * 0.5;
    const length = UNITS * (0.35 + random() * 0.5);
    const x = random() * UNITS * 1.1 - UNITS * 0.2;
    dryStroke(
      pen,
      [x, y],
      [x + length, y + (random() - 0.5) * 30],
      40 + random() * 90,
      strokes[i % 3] ?? MIST,
      0.07 + 0.07 * random(),
      i + 3,
      12,
    );
    yield;
  }
  const glow = (x: number, y: number, radius: number, stops: readonly (readonly [number, string])[]) => {
    const light = pen.createRadialGradient(x, y, 0, x, y, radius);
    for (const [at, color] of stops) light.addColorStop(at, color);
    pen.fillStyle = light;
    pen.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  };
  for (let i = 0; i < 9; i++)
    glow(random() * UNITS, random() * UNITS * 0.5, UNITS * (0.06 + random() * 0.14), [
      [0.3, "rgba(255,246,220,.2)"],
      [0.85, "rgba(255,246,220,.12)"],
      [1, "rgba(255,246,220,0)"],
    ]);
  /* a low sun, in the upper left like all light in the scene */
  const sun = UNITS * 0.24;
  glow(sun, sun, sun, [
    [0, "rgba(255,240,200,.85)"],
    [0.2, "rgba(255,232,184,.5)"],
    [1, "rgba(255,232,184,0)"],
  ]);
  trace(pen, rough(oval(sun, sun, UNITS * 0.036, UNITS * 0.036, 40)[0]?.points ?? [], 3, 3, 20));
  pen.fillStyle = "#fff3d2";
  pen.fill();
}

interface PeakOptions {
  spires?: number;
  ink?: number;
  green?: string;
}

/** Sheer rock: several spires with one shaded side each, washed, then a few brush lines. */
function* peak(
  pen: Pen,
  [cx, base, width, height, seed]: readonly [number, number, number, number, number],
  color: string,
  { spires = 4, ink = 0, green }: PeakOptions = {},
): Painting {
  const random = randomFrom(seed);
  const outline: Point[] = [[cx - width * 0.5, base]];
  const tips: { x: number; y: number; size: number; height: number }[] = [];
  for (let i = 0; i < spires; i++) {
    const u = (i + 0.5) / spires;
    const rise = 1 - Math.abs(u * 2 - 1) ** 1.7 * 0.62;
    const high = height * rise * (0.78 + random() * 0.3);
    const x = cx + (u - 0.5) * width * 0.86;
    const size = width / spires;
    outline.push(
      [x - size * 0.42, base - high * (0.5 + random() * 0.16)],
      [x - size * 0.2, base - high * 0.86],
      [x - size * 0.05, base - high],
      [x + size * 0.12, base - high * 0.95],
      [x + size * 0.26, base - high * (0.66 + random() * 0.12)],
    );
    tips.push({ x, y: base - high, size, height: high });
  }
  outline.push([cx + width * 0.52, base]);
  const edge = wash(pen, outline, color, seed, {
    step: height * 0.08,
    amount: width * 0.022,
    rim: 5,
    blooms: 9,
  });
  yield;
  const dark = tinted(color, [0.76, 0.79, 0.84]);
  for (const { x, y, size, height: high } of tips) {
    pen.save();
    trace(pen, edge);
    pen.clip();
    const shade: Point[] = [[x - size * 0.02, y - 10]];
    for (let i = 1; i < 8; i++)
      shade.push([x + size * ((i % 2 ? 0.13 : -0.06) + (random() - 0.5) * 0.1), y + high * i * 0.14]);
    shade.push(
      [x + size * 0.72, y + high],
      [x + size * 0.62, y + high * 0.4],
      [x + size * 0.22, y],
    );
    wash(pen, shade, dark, seed + 3, {
      alpha: 0.75,
      step: high * 0.09,
      amount: size * 0.05,
      blooms: 3,
      rim: 3,
    });
    for (let i = 0; i < 4; i++) {
      const from = x - size * (0.05 + random() * 0.3);
      const top = y + high * (0.12 + random() * 0.4);
      dryStroke(
        pen,
        [from, top],
        [from - size * 0.05, top + high * (0.16 + random() * 0.2)],
        size * 0.12,
        dark,
        0.4,
        seed + i * 3,
        3,
      );
    }
    pen.restore();
    yield;
  }
  if (green) {
    pen.save();
    trace(pen, edge);
    pen.clip();
    pen.globalAlpha = 0.75;
    for (let i = 0; i < spires * 7; i++) {
      const tip = tips[i % spires];
      if (!tip) continue;
      const x = tip.x + (random() - 0.6) * tip.size * 0.8;
      const y = tip.y + tip.height * (0.06 + random() * 0.6);
      pen.fillStyle = i % 3 ? green : tinted(green, [0.8, 0.84, 0.84]);
      for (let k = 0; k < 5; k++) {
        pen.beginPath();
        pen.ellipse(
          x + (random() - 0.5) * tip.size * 0.3,
          y + (random() - 0.5) * 9,
          tip.size * (0.05 + random() * 0.05),
          tip.size * 0.03,
          0,
          0,
          7,
        );
        pen.fill();
      }
    }
    pen.restore();
  }
  if (!ink) return;
  pen.globalAlpha = ink;
  for (const { x, y, size: s, height: h } of tips) {
    const line = (width: number, ...points: readonly (readonly [number, number])[]) => {
      const [start, ...curve] = points.map(([u, v]) => `${x + s * u},${y + h * v}`);
      brushLine(pen, `M${start} C${curve.join(" ")}`, width);
    };
    line(6, [-0.04, 0], [-0.2, 0.12], [-0.22, 0.2], [-0.34, 0.42]);
    line(4.5, [0, 0.01], [0.12, 0.14], [-0.02, 0.24], [0.08, 0.46]);
    line(3.4, [-0.16, 0.3], [-0.12, 0.4], [-0.18, 0.46], [-0.14, 0.6]);
  }
  pen.globalAlpha = 1;
}

/** Lying mist: long soft-topped bands. */
function* veil(pen: Pen, y: number, height: number, seed: number, color: string, alpha: number): Painting {
  const random = randomFrom(seed);
  for (let i = 0; i < 7; i++) {
    const cx = random() * 1800 - 100;
    const width = 360 + random() * 620;
    const cy = y + (random() - 0.5) * height * 0.5;
    const high = height * (0.24 + random() * 0.3);
    const soft = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
    soft.addColorStop(0, color);
    soft.addColorStop(0.6, color);
    soft.addColorStop(1, `${color}00`);
    pen.save();
    pen.globalAlpha = alpha * (0.45 + random() * 0.4);
    pen.translate(cx, cy);
    pen.scale(width / 2, high);
    pen.fillStyle = soft;
    pen.beginPath();
    pen.arc(0, 0, 1, 0, 7);
    pen.fill();
    pen.restore();
    dryStroke(
      pen,
      [cx - width * 0.42, cy - high * 0.5],
      [cx + width * 0.36, cy - high * 0.4],
      high * 0.3,
      "#fffaf0",
      0.3 * alpha,
      seed + i,
      -high * 0.2,
    );
    yield;
  }
}

/** Everything painted so far dissolves into mist toward the bottom. */
function dissolve(pen: Pen, from: number, to: number, color: string) {
  const fade = pen.createLinearGradient(0, from, 0, to);
  fade.addColorStop(0, `${color}00`);
  fade.addColorStop(1, color);
  pen.save();
  pen.globalCompositeOperation = "source-atop";
  pen.fillStyle = fade;
  pen.fillRect(0, from, UNITS, to - from);
  pen.fillStyle = color;
  pen.fillRect(0, to - 1, UNITS, UNITS);
  pen.restore();
}

function* paintFarPeaks(pen: Pen): Painting {
  for (let i = 0; i < 9; i++) {
    const random = randomFrom(i * 31 + 5);
    const x = random() * 1700 - 100;
    const y = 110 + random() * 330;
    const width = 300 + random() * 520;
    dryStroke(
      pen,
      [x, y],
      [x + width, y - 16 + random() * 24],
      26 + random() * 40,
      i % 3 ? "#fff3d8" : "#c9b8a0",
      0.42,
      i + 9,
      -14,
    );
    yield;
  }
  for (const [x, width, height, seed, spires] of [
    [150, 300, 540, 3, 3],
    [500, 250, 590, 9, 3],
    [800, 300, 500, 12, 3],
    [1090, 260, 630, 4, 3],
    [1420, 320, 570, 21, 4],
  ] as const)
    yield* peak(pen, [x, 860, width, height, seed], "#b4c4bb", { spires });
  dissolve(pen, 440, 800, "#e4dcc0");
}

/* The design has a small roofed shelter on one of these peaks. It is left out on purpose: a
   building on top of a tall rock could be read as a place from a series. */
function* paintMiddlePeaks(pen: Pen): Painting {
  for (const [x, width, height, seed, spires] of [
    [40, 340, 750, 3, 3],
    [610, 190, 630, 15, 2],
    [985, 230, 710, 14, 2],
    [1540, 330, 790, 27, 3],
  ] as const)
    yield* peak(pen, [x, 930, width, height, seed], "#8fa8a4", {
      spires,
      ink: 0.32,
      green: "#7e9279",
    });
  yield* veil(pen, 700, 130, 8, "#eee4c8", 0.8);
  dissolve(pen, 560, 900, "#dfdcc4");
}

function* paintNearPeaks(pen: Pen): Painting {
  for (const [x, width, height, seed, spires] of [
    [-30, 340, 870, 31, 3],
    [215, 170, 580, 33, 2],
    [1390, 210, 670, 38, 2],
    [1625, 320, 930, 36, 3],
  ] as const)
    yield* peak(pen, [x, 1010, width, height, seed], "#6f8c88", {
      spires,
      ink: 0.55,
      green: "#5f7a5c",
    });
  yield* veil(pen, 800, 150, 41, "#f0e7cc", 0.9);
  dissolve(pen, 690, 960, "#dcdcc6");
}

/** Mist below the terrace, with the tips of a few peaks. */
function* paintLowMist(pen: Pen): Painting {
  const rise = pen.createLinearGradient(0, 900, 0, 1240);
  rise.addColorStop(0, `${MIST}00`);
  rise.addColorStop(0.35, "#d9dbc7");
  rise.addColorStop(1, MIST);
  pen.fillStyle = rise;
  pen.fillRect(0, 900, UNITS, 700);
  yield* peak(pen, [300, 1420, 240, 320, 51], "#b9c3b2", { spires: 3 });
  yield* peak(pen, [1270, 1420, 260, 340, 53], "#b9c3b2", { spires: 3 });
  const cover = pen.createLinearGradient(0, 1120, 0, 1290);
  cover.addColorStop(0, `${MIST}00`);
  cover.addColorStop(1, MIST);
  pen.fillStyle = cover;
  pen.fillRect(0, 1120, UNITS, 480);
  yield* veil(pen, 960, 120, 61, "#f6eed8", 0.9);
  yield* veil(pen, 1180, 150, 63, "#f3ecd6", 0.95);
  yield* veil(pen, 1330, 170, 67, MIST, 1);
}

/** From the farthest to the nearest. The first one is opaque and stands alone until the rest is painted. */
export const SKY_SHEETS: readonly SkySheet[] = [
  { depth: 0, detail: 1, paint: paintAir },
  { depth: 0.25, detail: 1, paint: paintFarPeaks },
  { depth: 0.5, detail: 1.5, paint: paintMiddlePeaks },
  { depth: 0.8, detail: 1.5, paint: paintNearPeaks },
  { depth: 1.15, detail: 1, paint: paintLowMist },
];

/** Paints one sheet on a new canvas, step by step. */
export function* paintSheet(sheet: SkySheet, size: number, done: (source: HTMLCanvasElement) => void): Painting {
  const source = canvas(size, size, () => undefined);
  const pen = penOf(source);
  if (pen) {
    pen.scale(size / UNITS, size / UNITS);
    yield* sheet.paint(pen);
  }
  done(source);
}
