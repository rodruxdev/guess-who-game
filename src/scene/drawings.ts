import { oval, polygon, randomFrom, type Point, type Stroke } from "./brush";
import { brushLine, canvas, flat, tinted, trace, type Pen } from "./paint";
import type { ElementKind } from "./symbols";

/**
 * Frame-by-frame drawings, ported from design/game-platform/04-painted-sky.html. Every frame has
 * its own canvas, so no drawing can bleed into the next one.
 */
export interface Drawing {
  frames: number;
  width: number;
  height: number;
  /** Paints one frame. `turn` goes once around, from 0 to 2π, over all frames. */
  paint: (pen: Pen, frame: number, turn: number) => void;
}

export const paintFrame = ({ frames, width, height, paint }: Drawing, frame: number, scale: number) =>
  canvas(Math.round(width * scale), Math.round(height * scale), (pen) => {
    pen.scale(scale, scale);
    paint(pen, frame, (frame / frames) * Math.PI * 2);
  });

const FOAM = "#fffdf4";
const PALE = "#fffdf4";
const TAU = Math.PI * 2;

/* ---------- Above the pillars ---------- */

export interface BowlDrawing extends Drawing {
  /** Size in the scene. */
  size: readonly [width: number, height: number];
  /** Height of the point that touches the bowl, as a share. It never moves between frames. */
  foot: number;
}

const fire: BowlDrawing = {
  frames: 6,
  width: 256,
  height: 300,
  size: [1.4, 1.64],
  foot: 0.05,
  paint(pen, _, t) {
    const flame = (s: number, color: string, offset: number, line: number, shadow?: string) => {
      const a = Math.sin(t + offset) * 14 * s;
      const b = Math.cos(t * 2 + offset) * 8 * s;
      const [x, y] = [128, 284];
      const h = 236 * s * (1 + 0.05 * Math.sin(t * 2 + offset));
      flat(
        pen,
        `M${x},${y} C${x - 96 * s},${y} ${x - 104 * s + b},${y - h * 0.4} ${x - 54 * s},${y - h * 0.56} C${x - 54 * s},${y - h * 0.42} ${x - 32 * s},${y - h * 0.4} ${x - 28 * s},${y - h * 0.5} C${x - 34 * s + a},${y - h * 0.78} ${x - 4 * s + a},${y - h * 0.84} ${x + 4 * s + a * 1.6},${y - h} C${x + 30 * s + a},${y - h * 0.8} ${x + 16 * s},${y - h * 0.62} ${x + 40 * s},${y - h * 0.5} C${x + 50 * s},${y - h * 0.56} ${x + 54 * s},${y - h * 0.64} ${x + 52 * s + b},${y - h * 0.74} C${x + 104 * s + b},${y - h * 0.42} ${x + 96 * s},${y} ${x},${y}Z`,
        color,
        { line, shadow, shadowTint: [1, 0.8, 0.7] },
      );
    };
    flame(1, "#d9793f", 0, 7, "M150,0 L256,0 L256,300 L130,300 C190,220 160,120 150,0Z");
    flame(0.66, "#e9ac52", 1.4, 0);
    flame(0.34, "#f8e4b0", 2.6, 0);
  },
};

/** Point on a smooth curve through all guides. */
function along(guides: readonly Point[], u: number): Point {
  const q = u * (guides.length - 1);
  const k = Math.min(guides.length - 2, Math.floor(q));
  const f = q - k;
  const at = (i: number) => guides[Math.max(0, Math.min(guides.length - 1, i))] ?? [0, 0];
  const [p, a, c, e] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
  const mix = (d: 0 | 1) =>
    0.5 *
    (2 * a[d] +
      (c[d] - p[d]) * f +
      (2 * p[d] - 5 * a[d] + 4 * c[d] - e[d]) * f * f +
      (3 * a[d] - p[d] - 3 * c[d] + e[d]) * f * f * f);
  return [mix(0), mix(1)];
}

/** A leaping splash: two jets leave the bowl together, bend apart and break into foam. */
const water: BowlDrawing = {
  frames: 8,
  width: 320,
  height: 340,
  size: [1.6, 1.7],
  foot: 0.055,
  paint(pen, frame, t) {
    const base = 316;
    const a = Math.sin(t) * 5;
    const b = Math.cos(t) * 4;
    const jet = (guides: readonly Point[], from: number, to: number, phase: number, lit: number) => {
      const width = (u: number) =>
        (from + (to - from) * u ** 0.8) * (u < 0.12 ? 1.35 - u * 2.9 : 1) +
        Math.sin(u * 13 - t + phase) * 2.4 * (1 - u);
      const beside = (u: number, share: number): Point => {
        const p = along(guides, u);
        const e = along(guides, Math.min(1, u + 0.012));
        const f = along(guides, Math.max(0, u - 0.012));
        const length = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1;
        const w = width(u) * share;
        return [p[0] + ((e[1] - f[1]) / length) * w, p[1] - ((e[0] - f[0]) / length) * w];
      };
      const strip = (left: number, right: number): Stroke[] => {
        const steps = Array.from({ length: 71 }, (_, i) => i / 70);
        return polygon([
          ...steps.map((u) => beside(u, left)),
          ...steps.reverse().map((u) => beside(u, right)),
        ]);
      };
      const shape = strip(0.5, -0.5);
      const blob = (x: number, y: number, rx: number, ry: number, count: number) =>
        flat(pen, oval(x, y, rx, ry, count), FOAM, { line: 4 });
      return {
        ink: () => brushLine(pen, shape, 12),
        fill() {
          trace(pen, shape);
          pen.fillStyle = "#86adbd";
          pen.fill();
          trace(pen, strip(-0.5 * lit, -0.12 * lit));
          pen.fillStyle = "#557f98";
          pen.fill();
          /* light streaks travel along the jet */
          for (const [k, share, line] of [
            [0, 0.26, 8],
            [1, 0.06, 5.5],
          ] as const) {
            const at = ((frame / 8 + k / 2 + phase * 0.13) % 1) * 1.15 - 0.15;
            const start = Math.max(0.04, at);
            const end = Math.min(0.84, at + 0.24);
            if (end - start <= 0.05) continue;
            const points = Array.from({ length: 19 }, (_, i) =>
              beside(start + ((end - start) * i) / 18, share * lit),
            );
            brushLine(pen, [{ points, closed: false }], line, "#eef3e8");
          }
        },
        foam(count: number, size: number) {
          for (let k = 0; k < count; k++) {
            const p = beside(1 - (count - 1 - k) * 0.085, 0.46 * lit);
            const s = size * (1 - k * 0.09) + Math.sin(t + k * 1.7) * 1.5;
            blob(p[0], p[1], s, s * 0.92, 14);
          }
          const end = along(guides, 1);
          blob(end[0], end[1] + 3, size * 0.8, size * 0.85, 12);
        },
      };
    };
    const high = jet(
      [
        [172, 322],
        [166, 268],
        [138, 204],
        [128, 144],
        [150, 88 + b],
        [200 + a, 64 + b],
        [246 + a, 86 + b],
        [262 + a, 126 + b],
      ],
      66,
      17,
      0,
      1,
    );
    const low = jet(
      [
        [146, 322],
        [140, 284],
        [112, 240],
        [82 - a * 0.6, 214 - b],
        [54 - a * 0.6, 214 - b],
        [36 - a * 0.6, 238 - b],
      ],
      50,
      13,
      2,
      -1,
    );
    low.ink();
    low.fill();
    low.foam(3, 12);
    high.ink();
    high.fill();
    high.foam(5, 15);
    (
      [
        [236, 52],
        [120, 70],
        [270, 96],
        [70, 190],
        [180, 40],
      ] as const
    ).forEach(([x, y], k) => {
      const u = (frame / 8 + k / 5) % 1;
      const s = (1 - u) * 7 + 3.2;
      const cx = x + a + (k % 2 ? -22 : 22) * u;
      const cy = y - Math.sin(u * Math.PI) * 24 + u * 22;
      flat(pen, oval(cx, cy, s, s * 1.2, 12), "#b9d3d6", { line: 3.4 });
    });
    const pool = Array.from({ length: 40 }, (_, k): Point => {
      const angle = (k / 40) * TAU;
      return [
        160 + Math.cos(angle) * (72 + Math.sin(angle * 5 + t) * 3),
        base + Math.sin(angle) * 16,
      ];
    });
    pen.save();
    pen.beginPath();
    pen.rect(0, base - 3, 320, 60);
    pen.clip();
    flat(pen, polygon(pool), "#c9dcd8", { line: 5 });
    pen.restore();
    for (const [x, y, s] of [
      [94, base + 1, 11],
      [118, base + 10, 13],
      [160, base + 13, 12],
      [200, base + 10, 13],
      [225, base, 10],
    ] as const)
      flat(pen, oval(x, y + Math.sin(t + x) * 1.5, s, s * 0.78, 12), FOAM, { line: 4 });
  },
};

/** The lowest stone rests in the bowl, only the others float. */
const earth: BowlDrawing = {
  frames: 6,
  width: 256,
  height: 330,
  size: [1.25, 1.61],
  foot: 0.046,
  paint(pen, _, t) {
    const stone = (
      x: number,
      middle: number,
      s: number,
      color: string,
      seed: number,
      phase: number,
      float: number,
    ) => {
      const y = middle + Math.sin(t + phase) * float;
      const random = randomFrom(seed);
      const points = Array.from({ length: 8 }, (_, k): Point => {
        const angle = (k / 8) * TAU + 0.2;
        return [
          x + Math.cos(angle) * s * (0.86 + random() * 0.24),
          y + Math.sin(angle) * s * 0.76 * (0.86 + random() * 0.24),
        ];
      });
      flat(pen, polygon(points), color, {
        line: s * 0.06 + 3,
        shadow: `M${x + s * 0.15},${y - s * 1.2} L${x + s * 1.4},${y - s * 1.2} L${x + s * 1.4},${y + s * 1.2} L${x - s * 0.5},${y + s * 1.2} L${x + s * 0.05},${y + s * 0.2}Z`,
      });
      if (s > 20)
        brushLine(
          pen,
          `M${x - s * 0.5},${y - s * 0.2} L${x - s * 0.15},${y + s * 0.05} L${x - s * 0.3},${y + s * 0.4}`,
          s * 0.06 + 1.5,
        );
    };
    stone(126, 258, 72, "#8d9a80", 5, 0, 0);
    stone(136, 148, 46, "#a9ad8c", 9, 1.2, 7);
    stone(122, 74, 30, "#8d9a80", 14, 2.4, 8);
    for (const [x, y, s, phase] of [
      [46, 176, 10, 1],
      [212, 170, 13, 3],
      [202, 92, 9, 5],
    ] as const)
      stone(x, y, s, "#d8b98a", phase + 3, phase, 8);
    flat(pen, oval(128, 314, 58, 10, 26), "#a98a63", { line: 4 });
  },
};

/** A loose spiral of wind standing on its point. */
const air: BowlDrawing = {
  frames: 6,
  width: 288,
  height: 330,
  size: [1.4, 1.6],
  foot: 0.046,
  paint(pen, _, t) {
    flat(pen, oval(144, 314, 40, 9, 24), PALE, { line: 4 });
    const turns = [
      [72, 104, 10],
      [140, 78, -5],
      [206, 52, 4],
      [264, 28, 0],
    ] as const;
    for (let k = 3; k >= 0; k--) {
      const [y, radius, shift] = turns[k] ?? turns[0];
      const start = t + k * 1.7;
      const points = Array.from({ length: 35 }, (_, s): Point => {
        const u = s / 34;
        const angle = start + u * 5;
        return [
          144 + Math.cos(angle) * radius * (0.78 + 0.26 * u) + shift,
          y + Math.sin(angle) * radius * 0.24 + u * 18,
        ];
      });
      const ribbon = [{ points, closed: false }];
      brushLine(pen, ribbon, 30 - k * 3);
      brushLine(pen, ribbon, 21 - k * 2.6, PALE);
      brushLine(
        pen,
        [{ points: points.map(([x, py]): Point => [x, py + 3]), closed: false }],
        6 - k,
        "#a9b8ac",
      );
    }
  },
};

export const BOWL_DRAWINGS: Record<ElementKind, BowlDrawing> = { water, fire, air, earth };

/* ---------- Streamers ---------- */

/** A long plain cloth on a pole. The wave runs along it. */
export const streamer = (color: string): Drawing => ({
  frames: 8,
  width: 520,
  height: 420,
  paint(pen, _, t) {
    flat(pen, "M28,418 L30,14 L40,14 L42,418Z", "#6f5140", { line: 5 });
    flat(pen, oval(35, 12, 9, 9, 14), "#b99550", { line: 4 });
    const steps = Array.from({ length: 31 }, (_, k) => k / 30);
    const wave = (u: number) => 58 + u * 96 + Math.sin(u * 8 - t) * 26 * u;
    const top = steps.map(
      (u): Point => [40 + u * (430 - u * 40), wave(u) + Math.sin(u * 15 - t * 2) * 6 * u],
    );
    const bottom = steps.map((u, k): Point => {
      const [x, y] = top[k] ?? [0, 0];
      return [x - 8 * u, y + (42 - u * 20) * (1 - 0.25 * Math.sin(u * 8 - t + 1))];
    });
    const fold = steps.map(
      (u): Point => [
        40 + u * 400,
        wave(u) + (42 - u * 20) * (0.55 + 0.3 * Math.sin(u * 8 - t)),
      ],
    );
    flat(pen, polygon([...top, ...bottom.reverse()]), color, {
      line: 4.6,
      shadowTint: [0.78, 0.74, 0.74],
      shadow: polygon([...fold, [470, 400], [30, 400]]),
    });
  },
});

/* ---------- What a card stirs up when it lands ---------- */

export const LANDING_FRAMES = 8;
const LANDING_WIDTH = 360;
const LANDING_HEIGHT = 330;
const [MIDDLE, GROUND] = [180, 284];

type Landing = (pen: Pen, frame: number, u: number) => void;

/** A splash: one rounded jet rises from a spreading ripple and throws big drops. */
const splash: Landing = (pen, _, u) => {
  const rise = Math.sin(Math.PI * Math.min(1, 0.24 + u * 0.74));
  const w = 40 * (1 - u * 0.4);
  const h = 176 * rise;
  const x = MIDDLE;
  const y = GROUND;
  const style = { line: 10, shadowColor: "#2f6f9f" };
  flat(pen, oval(x, y, 78 + u * 70, 22 + u * 6, 36), "#5aaad8", style);
  flat(pen, oval(x, y - 2, 50 + u * 62, 11 + u * 5, 32), "#d6f0fa", { line: 0 });
  flat(pen, oval(x, y - 1, 34 + u * 40, 7 + u * 3, 28), "#5aaad8", { line: 0 });
  if (h > 40)
    flat(
      pen,
      `M${x - w * 1.7},${y} C${x - w * 0.9},${y - h * 0.2} ${x - w * 0.7},${y - h * 0.5} ${x - w * 0.8},${y - h * 0.76} C${x - w * 0.8},${y - h * 1.06} ${x + w * 0.8},${y - h * 1.06} ${x + w * 0.8},${y - h * 0.76} C${x + w * 0.7},${y - h * 0.5} ${x + w * 0.9},${y - h * 0.2} ${x + w * 1.7},${y}Z`,
      "#66b5e0",
      { ...style, shadow: "M192,0 L360,0 L360,330 L196,330 C208,230 204,130 192,0Z" },
    );
  if (h > 60)
    brushLine(
      pen,
      `M${x - w * 0.34},${y - h * 0.3} Q${x - w * 0.42},${y - h * 0.6} ${x - w * 0.3},${y - h * 0.8}`,
      10,
      "#eefafe",
    );
  /* drops fly out on arcs, points trailing */
  for (const [angle, speed] of [
    [-1.02, 1],
    [-0.5, 1.28],
    [0.5, 1.22],
    [1.02, 0.96],
  ] as const) {
    const time = 0.18 + u * 0.82;
    const s = 20 - u * 7;
    const dx = Math.sin(angle) * 170;
    const dy = -Math.cos(angle) * speed * 330;
    pen.save();
    pen.translate(x + dx * time, y - 30 + dy * time + time * time * 250);
    pen.rotate(Math.atan2(dy + time * 500, dx) - Math.PI / 2);
    flat(
      pen,
      `M0,${-s * 1.9} C${s * 0.4},${-s} ${s},${-s * 0.5} ${s},${s * 0.1} C${s},${s * 1.3} ${-s},${s * 1.3} ${-s},${s * 0.1} C${-s},${-s * 0.5} ${-s * 0.4},${-s} 0,${-s * 1.9}Z`,
      "#7cc6ea",
      { line: 7 },
    );
    pen.restore();
  }
};

/** Big stones jump out of a low, pale dust cloud. */
const stones: Landing = (pen, _, u) => {
  const reach = 104 + u * 52;
  const cloud = Array.from({ length: 31 }, (_, k): Point => {
    const v = (k / 30) * 2 - 1;
    return [
      MIDDLE + v * reach,
      286 - (1 - v * v) * (34 + u * 26) - Math.abs(Math.sin((v + 1) * 7.85)) * (24 - u * 8),
    ];
  });
  flat(
    pen,
    polygon([...cloud, [MIDDLE + reach, 296], [MIDDLE - reach, 296]]),
    "#f0dfb6",
    { line: 8, shadowColor: "#d6bd8a", shadow: "M200,0 L360,0 L360,330 L176,330Z" },
  );
  (
    [
      [-0.95, 118, 34, "#8b9a70"],
      [-0.3, 186, 27, "#a4a07a"],
      [0.36, 214, 38, "#7c8f5f"],
      [1, 124, 30, "#96996f"],
    ] as const
  ).forEach(([angle, far, size, color], k) => {
    const random = randomFrom(k * 13 + 5);
    const distance = far * Math.min(1, 0.35 + u * 1.1);
    const x = MIDDLE + Math.sin(angle) * distance;
    const y = 262 - Math.cos(angle) * distance + u * u * 120;
    const s = size * (1 - u * 0.25);
    const points = Array.from({ length: 7 }, (_, q): Point => {
      const turn = (q / 7) * TAU + u * 2.4 + k;
      return [
        x + Math.cos(turn) * s * (0.86 + random() * 0.22),
        y + Math.sin(turn) * s * (0.8 + random() * 0.22),
      ];
    });
    flat(pen, polygon(points), color, {
      line: 9,
      shadowColor: "#5b6746",
      shadow: `M${x + 6},0 L360,0 L360,330 L${x - 10},330Z`,
    });
    if (s > 24)
      brushLine(
        pen,
        `M${x - s * 0.45},${y - s * 0.15} L${x - s * 0.05},${y + s * 0.1} L${x - s * 0.2},${y + s * 0.45}`,
        6,
      );
  });
};

/** One tall flame flares and breaks off. */
const flare: Landing = (pen, frame, u) => {
  const rise = Math.sin(Math.PI * Math.min(1, 0.2 + u * 0.78));
  const x = MIDDLE;
  const y = 292 - u * u * 46;
  const lean = Math.sin(frame * 1.9) * 16;
  const flame = (scale: number, color: string, line: number) => {
    const w = 92 * (1 - u * 0.45) * scale;
    const h = 252 * rise * scale;
    flat(
      pen,
      `M${x},${y} C${x - w * 1.5},${y - 8} ${x - w * 1.25},${y - h * 0.5} ${x - w * 0.62},${y - h * 0.68} C${x - w * 0.7},${y - h * 0.46} ${x - w * 0.3},${y - h * 0.42} ${x - w * 0.26},${y - h * 0.56} C${x - w * 0.34 + lean},${y - h * 0.84} ${x + lean},${y - h * 0.9} ${x + w * 0.16 + lean * 1.4},${y - h} C${x + w * 0.5 + lean},${y - h * 0.74} ${x + w * 0.24},${y - h * 0.58} ${x + w * 0.52},${y - h * 0.46} C${x + w * 0.7},${y - h * 0.54} ${x + w * 0.72},${y - h * 0.66} ${x + w * 0.72},${y - h * 0.74} C${x + w * 1.4},${y - h * 0.4} ${x + w * 1.3},${y - 6} ${x},${y}Z`,
      color,
      {
        line,
        shadowColor: tinted(color, [0.86, 0.68, 0.6]),
        shadow:
          scale === 1 ? "M205,0 L360,0 L360,330 L190,330 C250,230 220,120 205,0Z" : undefined,
      },
    );
  };
  flame(1, "#e8702f", 11);
  flame(0.62, "#f8b440", 0);
  flame(0.32, "#fff0b4", 0);
  if (frame < 2 || frame > 6) return;
  [-88, -46, 58, 96].forEach((dx, k) =>
    flat(
      pen,
      oval(
        x + dx * (0.6 + u * 0.6),
        y - (90 + k * 34) * rise - u * 50,
        9 * (1 - u) + 3,
        11 * (1 - u) + 3,
        10,
      ),
      "#f8b440",
      { line: 6 },
    ),
  );
};

/** A whirl of wind opens and lets a few leaves go. */
const whirl: Landing = (pen, _, u) => {
  const rise = Math.sin(Math.PI * Math.min(1, 0.22 + u * 0.74));
  [66, 100, 136].forEach((_, i, radii) => {
    const k = 2 - i;
    const radius = (radii[k] ?? 66) * (0.55 + u * 0.5);
    const y = 270 - k * 64 * rise - u * 18;
    const points = Array.from({ length: 35 }, (_, s): Point => {
      const v = s / 34;
      const angle = -u * 7 + k * 1.9 - v * 5.1;
      return [
        MIDDLE + Math.cos(angle) * radius * (0.72 + 0.28 * v),
        y + Math.sin(angle) * radius * 0.3 - v * 20,
      ];
    });
    const ribbon = [{ points, closed: false }];
    brushLine(pen, ribbon, 38 * rise + 6);
    brushLine(pen, ribbon, 24 * rise + 2, k % 2 ? "#f7e2a4" : "#fffdf2");
  });
  for (let k = 0; k < 4; k++) {
    const angle = u * 5 + k * 1.6;
    pen.save();
    pen.translate(
      MIDDLE + Math.cos(angle) * (70 + u * 78),
      180 - u * 70 + Math.sin(angle) * 54,
    );
    pen.rotate(angle * 1.4);
    flat(
      pen,
      "M-22,0 C-8,-15 10,-13 22,0 C10,13 -8,13 -22,0Z",
      k % 2 ? "#d9822b" : "#8aa04e",
      { line: 7 },
    );
    pen.restore();
  }
};

/** Landing drawings have a pale edge that keeps them clear of the board. */
function withPaleEdge(draw: Landing): Drawing {
  const size = [LANDING_WIDTH, LANDING_HEIGHT] as const;
  return {
    frames: LANDING_FRAMES,
    width: LANDING_WIDTH,
    height: LANDING_HEIGHT,
    paint(pen, frame) {
      /* the scale of the target, so nothing is painted larger than it is shown */
      const { a: scale } = pen.getTransform();
      const layer = (paint: (layer: Pen) => void) =>
        canvas(Math.round(size[0] * scale), Math.round(size[1] * scale), (own) => {
          own.scale(scale, scale);
          paint(own);
        });
      const picture = layer((own) => draw(own, frame, frame / (LANDING_FRAMES - 1)));
      const edge = layer((own) => {
        own.drawImage(picture, 0, 0, ...size);
        own.globalCompositeOperation = "source-in";
        own.fillStyle = "#fff8e4";
        own.fillRect(0, 0, ...size);
      });
      pen.globalAlpha = frame === LANDING_FRAMES - 1 ? 0.55 : 1;
      for (let k = 0; k < 12; k++) {
        const angle = (k / 12) * TAU;
        pen.drawImage(edge, Math.cos(angle) * 8, Math.sin(angle) * 8, ...size);
      }
      pen.drawImage(picture, 0, 0, ...size);
      picture.width = edge.width = 0;
    },
  };
}

export const LANDINGS: Record<ElementKind, Drawing> = {
  water: withPaleEdge(splash),
  earth: withPaleEdge(stones),
  fire: withPaleEdge(flare),
  air: withPaleEdge(whirl),
};
