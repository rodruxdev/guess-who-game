import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { CREAM, ELEMENT_COLORS, INK, STONE } from "./palette";
import { canvas, dryStroke, handShape, outline, randomFrom, symbol, type Pen } from "./paint";
import { ELEMENT_KINDS, type ElementKind } from "./symbols";

export function toTexture(source: HTMLCanvasElement, anisotropy: number, repeat = false) {
  const texture = new CanvasTexture(source);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

/** One small tile of light brush marks. It is multiplied over every solid in the scene. */
export function paintBrushTile() {
  const size = 256;
  return canvas(size, size, (pen) => {
    const random = randomFrom(11);
    pen.fillStyle = "#f7f4ef";
    pen.fillRect(0, 0, size, size);
    for (let i = 0; i < 26; i++) {
      const x = random() * size;
      const y = random() * size;
      const length = 60 + random() * 110;
      const width = 8 + random() * 22;
      const color = random() > 0.5 ? "#ffffff" : "#cdbfb6";
      /* repeated on all sides, so the tile has no seam */
      for (const dx of [-size, 0, size])
        for (const dy of [-size, 0, size])
          dryStroke(
            pen,
            randomFrom(100 + i),
            [x + dx, y + dy],
            [x + dx + length, y + dy + length * 0.12],
            width,
            color,
            0.3,
          );
    }
  });
}

/* ---------- Element atlas ---------- */

const ATLAS = 1024;
const CELLS = {
  back: { y: 0, width: 256, height: 330 },
  slot: { y: 338, width: 256, height: 340 },
  band: { y: 686, width: 256, height: 92 },
  disc: { y: 786, width: 232, height: 232 },
} as const;
export type AtlasCell = keyof typeof CELLS;

/** Corners of an atlas cell as texture coordinates. */
export function atlasUv(cell: AtlasCell, kind: ElementKind) {
  const { y, width, height } = CELLS[cell];
  const x = ELEMENT_KINDS.indexOf(kind) * 256;
  const inset = 3;
  return {
    left: (x + inset) / ATLAS,
    right: (x + width - inset) / ATLAS,
    top: 1 - (y + inset) / ATLAS,
    bottom: 1 - (y + height - inset) / ATLAS,
  };
}

function washes(pen: Pen, seed: number, x: number, y: number, width: number, height: number) {
  const random = randomFrom(seed);
  for (let i = 0; i < 7; i++) {
    const top = y + random() * height;
    dryStroke(
      pen,
      random,
      [x - 10, top],
      [x + width + 20, top - 14 + random() * 20],
      18 + random() * 34,
      random() > 0.45 ? "#fff3da" : "#2b2430",
      0.1,
    );
  }
}

export function paintAtlas(target: HTMLCanvasElement, kind: ElementKind) {
  const pen = target.getContext("2d");
  if (!pen) return;
  const index = ELEMENT_KINDS.indexOf(kind);
  const left = index * 256;
  const color = ELEMENT_COLORS[kind];
  const cell = (name: AtlasCell, draw: (width: number, height: number) => void) => {
    const { y, width, height } = CELLS[name];
    pen.save();
    pen.translate(left, y);
    pen.beginPath();
    pen.rect(0, 0, width, height);
    pen.clip();
    draw(width, height);
    pen.restore();
  };
  cell("back", (width, height) => {
    pen.fillStyle = color.surface;
    pen.fillRect(0, 0, width, height);
    washes(pen, 20 + index, 0, 0, width, height);
    pen.strokeStyle = CREAM;
    pen.lineWidth = 4;
    pen.globalAlpha = 0.7;
    pen.beginPath();
    pen.roundRect(20, 20, width - 40, height - 40, 20);
    pen.stroke();
    pen.globalAlpha = 1;
    symbol(pen, kind, width / 2, height / 2, 142, CREAM);
  });
  cell("slot", (width, height) => {
    pen.fillStyle = color.surface;
    pen.fillRect(0, 0, width, height);
    washes(pen, 40 + index, 0, 0, width, height);
    handShape(
      pen,
      randomFrom(60 + index),
      [
        [18, 26],
        [width - 18, 24],
        [width - 16, height - 14],
        [16, height - 14],
      ],
      4,
    );
    pen.fillStyle = color.slot;
    pen.fill();
    outline(pen, 5, INK, 0.75);
    symbol(pen, kind, width / 2, height / 2 + 6, 120, color.surface, 0.85);
  });
  cell("band", (width, height) => {
    pen.fillStyle = color.surface;
    pen.fillRect(0, 0, width, height);
    washes(pen, 80 + index, 0, 0, width, height);
    symbol(pen, kind, width / 2, height / 2, 58, CREAM);
    pen.fillStyle = CREAM;
    pen.globalAlpha = 0.6;
    pen.fillRect(26, height / 2 - 3, 44, 5);
    pen.fillRect(width - 70, height / 2 - 2, 44, 5);
  });
  cell("disc", (width, height) => {
    pen.fillStyle = color.surface;
    pen.fillRect(0, 0, width, height);
    washes(pen, 90 + index, 0, 0, width, height);
    symbol(pen, kind, width / 2, height / 2, 138, CREAM);
  });
}

export const atlasCanvas = () => canvas(ATLAS, ATLAS, () => undefined);

/* ---------- Terrace floor ---------- */

/** Paving laid in rings around the middle. The canvas covers the whole terrace. */
export function paintFloor(size: number) {
  return canvas(size, size, (pen) => {
    const random = randomFrom(5);
    pen.scale(size / 1000, size / 1000);
    pen.fillStyle = STONE.light;
    pen.fillRect(0, 0, 1000, 1000);
    const rings = [90, 175, 262, 350, 440, 540, 720];
    const tints = ["#e6d9bb", "#d2c4a5", "#dfcfae", "#cbbda3", "#d9ccb4", "#e0d0a8"];
    const slab = (inner: number, outer: number, from: number, to: number) => {
      pen.beginPath();
      pen.arc(500, 500, outer, from, to);
      pen.arc(500, 500, inner, to, from, true);
      pen.closePath();
    };
    rings.forEach((outer, ring) => {
      const inner = rings[ring - 1] ?? 0;
      const count = ring === 0 ? 1 : 5 + ring * 4;
      const turn = random() * 3;
      for (let i = 0; i < count; i++) {
        const from = turn + ((i + (random() - 0.5) * 0.24) / count) * Math.PI * 2;
        slab(inner, outer, from, turn + ((i + 1) / count) * Math.PI * 2);
        pen.fillStyle = tints[Math.floor(random() * tints.length)] ?? STONE.light;
        pen.fill();
        outline(pen, 4, "#6a594b", 0.8);
      }
    });
    for (let i = 0; i < 46; i++) {
      const x = random() * 1000;
      const y = random() * 1000;
      dryStroke(
        pen,
        random,
        [x, y],
        [x + 80 + random() * 160, y - 20 + random() * 30],
        14 + random() * 40,
        random() > 0.45 ? "#fff4d8" : "#a8937f",
        0.16,
      );
    }
    pen.lineCap = "round";
    for (let i = 0; i < 16; i++) {
      let x = random() * 1000;
      let y = random() * 1000;
      pen.beginPath();
      pen.moveTo(x, y);
      for (let k = 0; k < 4; k++) pen.lineTo((x += random() * 26 - 8), (y += random() * 22 - 8));
      outline(pen, 2, "#6d5b4d", 0.55);
    }
  });
}

/* ---------- Sky ---------- */

function mixSky(t: number) {
  const stops = [
    [126, 163, 172],
    [176, 200, 193],
    [226, 224, 200],
    [240, 219, 188],
    [226, 214, 206],
  ] as const;
  const at = Math.min(0.9999, Math.max(0, t)) * (stops.length - 1);
  const a = stops[Math.floor(at)] ?? stops[0];
  const b = stops[Math.floor(at) + 1] ?? a;
  const f = at % 1;
  const channel = (i: 0 | 1 | 2) => Math.round(a[i] + (b[i] - a[i]) * f);
  return `rgb(${channel(0)},${channel(1)},${channel(2)})`;
}

export function paintSky(size: number) {
  return canvas(size, size, (pen) => {
    const random = randomFrom(3);
    pen.scale(size / 1000, size / 1000);
    for (let y = 0; y < 1000; y += 20) {
      pen.fillStyle = mixSky(y / 1000);
      pen.fillRect(0, y, 1000, 21);
    }
    /* a low double sun, as two flat washes */
    pen.fillStyle = "#fff1cf";
    pen.globalAlpha = 0.4;
    pen.beginPath();
    pen.arc(235, 300, 105, 0, 7);
    pen.fill();
    pen.globalAlpha = 0.9;
    pen.beginPath();
    pen.arc(235, 300, 62, 0, 7);
    pen.fill();
    pen.globalAlpha = 1;
    for (let i = 0; i < 64; i++) {
      const y = random() * 1000;
      const x = random() * 1100 - 200;
      dryStroke(
        pen,
        random,
        [x, y],
        [x + 200 + random() * 420, y + (random() - 0.5) * 18],
        10 + random() * 34,
        random() > 0.35 ? "#fff6df" : mixSky(y / 1000 - 0.18),
        0.32,
      );
    }
  });
}

/** Distant table rocks on thin stems, each with a round grove on top. */
export function paintFarRocks(size: number) {
  return canvas(size, size, (pen) => {
    const random = randomFrom(21);
    pen.scale(size / 1000, size / 1000);
    const rock = (x: number, y: number, s: number, tone: number) => {
      const side = ["#a9bcbd", "#8fa5a8"][tone] ?? "#a9bcbd";
      const shade = ["#97acb0", "#7b9399"][tone] ?? "#97acb0";
      const top = ["#d3d8c3", "#c6cdb0"][tone] ?? "#d3d8c3";
      const leaf = ["#93aea0", "#7a9a86"][tone] ?? "#93aea0";
      for (const [dx, r] of [
        [-0.42, 0.2],
        [-0.12, 0.29],
        [0.24, 0.22],
      ] as const) {
        pen.fillStyle = leaf;
        pen.beginPath();
        pen.ellipse(x + dx * s, y - r * s * 0.7, r * s, r * s * 0.8, 0, 0, 7);
        pen.fill();
        outline(pen, 1.6, "#5d6d70", 0.45);
      }
      const stem = 880 - y;
      const body: [number, number][] = [
        [x - s, y],
        [x - s * 0.86, y + s * 0.3],
        [x - s * 0.42, y + s * 0.56],
        [x - s * 0.24, y + s * 1.1],
        [x - s * 0.3, y + stem],
        [x + s * 0.32, y + stem],
        [x + s * 0.2, y + s * 1.1],
        [x + s * 0.46, y + s * 0.5],
        [x + s * 0.9, y + s * 0.26],
        [x + s, y],
      ];
      handShape(pen, random, body, 5);
      pen.fillStyle = side;
      pen.fill();
      outline(pen, 1.8, "#5d6d70", 0.5);
      handShape(
        pen,
        random,
        [
          [x + s * 0.1, y + 4],
          [x + s * 0.02, y + s * 0.6],
          [x + s * 0.04, y + stem],
          [x + s * 0.3, y + stem],
          [x + s * 0.18, y + s * 1.1],
          [x + s * 0.44, y + s * 0.5],
          [x + s * 0.88, y + s * 0.26],
          [x + s * 0.98, y + 4],
        ],
        3,
      );
      pen.fillStyle = shade;
      pen.fill();
      pen.fillStyle = top;
      pen.beginPath();
      pen.ellipse(x, y, s, s * 0.13, 0, 0, 7);
      pen.fill();
      outline(pen, 1.8, "#5d6d70", 0.5);
    };
    rock(110, 470, 42, 0);
    rock(300, 420, 30, 0);
    rock(700, 440, 36, 0);
    rock(905, 400, 54, 0);
    rock(50, 330, 60, 1);
    rock(965, 560, 74, 1);
    rock(800, 300, 26, 0);
    /* stems dissolve into the clouds */
    pen.globalCompositeOperation = "destination-out";
    const fade = pen.createLinearGradient(0, 470, 0, 800);
    fade.addColorStop(0, "rgba(0,0,0,0)");
    fade.addColorStop(1, "rgba(0,0,0,1)");
    pen.fillStyle = fade;
    pen.fillRect(0, 470, 1000, 530);
  });
}

/** Flat-bottomed clouds. `rows` holds the height and size of each row. */
export function paintClouds(
  width: number,
  height: number,
  seed: number,
  rows: readonly { y: number; size: number; count: number }[],
) {
  return canvas(width, height, (pen) => {
    const random = randomFrom(seed);
    pen.scale(width / 1000, width / 1000);
    for (const { y, size, count } of rows)
      for (let i = 0; i < count; i++) {
        const x = ((i + 0.2 + random() * 0.6) / count) * 1000;
        const s = size * (0.7 + random() * 0.6);
        const puffs = [-1.5, -0.8, 0, 0.7, 1.4].map((dx) => ({
          x: x + dx * s,
          r: s * (0.36 + 0.4 * (1 - Math.abs(dx) / 2) * (0.7 + random() * 0.6)),
        }));
        const base = y + random() * size * 0.5;
        const trace = (grow: number) => {
          pen.beginPath();
          for (const p of puffs) {
            pen.moveTo(p.x - p.r - grow, base);
            pen.arc(p.x, base, p.r + grow, Math.PI, 0);
          }
          pen.roundRect(x - s * 2.2, base - s * 0.14, s * 4.4, s * 0.3, s * 0.15);
        };
        trace(1.6);
        pen.fillStyle = "rgba(141,124,138,.55)";
        pen.fill();
        trace(0);
        pen.fillStyle = "#fbf1dc";
        pen.fill();
        pen.save();
        pen.clip();
        pen.fillStyle = "#cfc0c6";
        pen.globalAlpha = 0.75;
        for (const p of puffs) {
          pen.beginPath();
          pen.ellipse(p.x + p.r * 0.4, base + s * 0.06, p.r * 0.95, p.r * 0.42, 0, 0, 7);
          pen.fill();
        }
        pen.restore();
      }
  });
}

/* ---------- Landing effects ---------- */

export const EFFECT_FRAMES = 6;
const EFFECT_SIZE = 160;

export const effectCanvas = () =>
  canvas(EFFECT_SIZE * EFFECT_FRAMES, EFFECT_SIZE * ELEMENT_KINDS.length, () => undefined);

export function effectUv(kind: ElementKind, frame: number) {
  const row = ELEMENT_KINDS.indexOf(kind);
  const edge = 0.004;
  return {
    left: frame / EFFECT_FRAMES + edge,
    right: (frame + 1) / EFFECT_FRAMES - edge,
    top: 1 - row / ELEMENT_KINDS.length - edge,
    bottom: 1 - (row + 1) / ELEMENT_KINDS.length + edge,
  };
}

/** Six drawings for each element: beads and arcs, blocks in dust, embers, or sails of wind. */
export function paintEffect(target: HTMLCanvasElement, kind: ElementKind) {
  const pen = target.getContext("2d");
  if (!pen) return;
  const row = ELEMENT_KINDS.indexOf(kind);
  for (let frame = 0; frame < EFFECT_FRAMES; frame++) {
    const u = (frame + 0.6) / EFFECT_FRAMES;
    const out = 1 - (1 - u) ** 2;
    const fade = u > 0.6 ? 1 - (u - 0.6) / 0.5 : 1;
    const random = randomFrom(300 + row);
    pen.save();
    pen.translate(frame * EFFECT_SIZE, row * EFFECT_SIZE);
    pen.beginPath();
    pen.rect(1, 1, EFFECT_SIZE - 2, EFFECT_SIZE - 2);
    pen.clip();
    pen.translate(EFFECT_SIZE / 2, EFFECT_SIZE * 0.74);
    pen.globalAlpha = fade;
    pen.lineJoin = "round";
    const piece = (draw: () => void, fill: string) => {
      pen.beginPath();
      draw();
      outline(pen, 7, CREAM);
      pen.fillStyle = fill;
      pen.fill();
      outline(pen, 2.2);
    };
    for (let i = 0; i < 9; i++) {
      const spread = ((i + 0.5) / 9 - 0.5) * 2;
      const angle = -Math.PI / 2 + spread * 1.15;
      const reach = (46 + random() * 40) * out;
      const x = Math.cos(angle) * reach * 1.05;
      const y = Math.sin(angle) * reach + 58 * u * u;
      const s = (5 + random() * 7) * (1.2 - u * 0.6);
      if (kind === "water") {
        piece(() => pen.arc(x, y, s, 0, 7), i % 3 ? "#8fb7c9" : "#d9ecec");
      } else if (kind === "earth") {
        if (i % 2)
          piece(
            () => pen.ellipse(x * 1.1, y * 0.35, s * 1.9, s * 1.4, 0, 0, 7),
            i % 3 ? "#d9c8a4" : "#c5b18c",
          );
        else {
          pen.save();
          pen.translate(x, y);
          pen.rotate(spread * 2 + u * 3);
          piece(() => pen.rect(-s, -s * 0.7, s * 2, s * 1.4), i % 4 ? "#8ba184" : "#a08f78");
          pen.restore();
        }
      } else if (kind === "fire") {
        const h = s * (3.2 - u * 1.4);
        piece(
          () => {
            pen.moveTo(x, y - h);
            pen.lineTo(x + s * 0.95, y - h * 0.2);
            pen.lineTo(x, y + h * 0.5);
            pen.lineTo(x - s * 0.95, y - h * 0.2);
            pen.closePath();
          },
          i % 3 === 0 ? "#f6cf6b" : i % 3 === 1 ? "#e8813f" : "#c9502f",
        );
      } else {
        const long = s * 3.4;
        pen.save();
        pen.translate(x, y * 0.85);
        pen.rotate(angle + 1.2 + u);
        piece(
          () => {
            pen.moveTo(-long, 0);
            pen.quadraticCurveTo(0, -s * 1.7, long, 0);
            pen.quadraticCurveTo(0, -s * 0.2, -long, 0);
            pen.closePath();
          },
          i % 3 ? "#f3e2b1" : "#dcb562",
        );
        pen.restore();
      }
    }
    if (kind === "water" && u < 0.85) {
      pen.beginPath();
      pen.ellipse(0, 6, 58 * out, 12 * out, 0, 0, 7);
      outline(pen, 7, CREAM);
      outline(pen, 3, "#5c7f9c");
    }
    pen.restore();
  }
}
