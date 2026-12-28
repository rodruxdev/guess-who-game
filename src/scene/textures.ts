import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { ATLAS_SIZE, atlasCell, BAND_MOTIFS, type AtlasCell } from "./atlas";
import { oval, polygon, randomFrom, rough, type Point } from "./brush";
import {
  brushLine,
  canvas,
  dryStroke,
  flat,
  penOf,
  symbol,
  tinted,
  trace,
  wash,
  washArea,
  type Painting,
  type Pen,
} from "./paint";
import { CREAM, ELEMENT_COLORS, PLAYER_WOOD } from "./palette";
import { TILE_GROUND } from "./solids";
import { ELEMENT_KINDS, type ElementKind } from "./symbols";

/* Painted surfaces, ported from design/game-platform/04-painted-sky.html. */

export function toTexture(source: HTMLCanvasElement, anisotropy: number, repeat = false) {
  const texture = new CanvasTexture(source);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

/* ---------- Wood, stone and paper ---------- */

/** Planks: a few long strokes. The tile is gray, and the solids bring the color of their wood. */
export function paintWoodTile() {
  return canvas(512, 512, (pen) => {
    pen.fillStyle = TILE_GROUND;
    pen.fillRect(0, 0, 512, 512);
    const random = randomFrom(3);
    for (let i = 0; i < 7; i++) {
      const y = 30 + i * 70 + random() * 20;
      dryStroke(
        pen,
        [-20 + random() * 160, y],
        [300 + random() * 240, y + random() * 10 - 5],
        16 + random() * 16,
        tinted(TILE_GROUND, i % 3 ? [0.87, 0.83, 0.79] : [1.1, 1.15, 1.21]),
        0.5,
        3 + i,
        4,
      );
    }
  });
}

/** Cut stone is almost flat, with a trace of the brush. */
export function paintStoneTile() {
  return canvas(256, 256, (pen) => {
    pen.fillStyle = TILE_GROUND;
    pen.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5; i++)
      dryStroke(
        pen,
        [10, 26 + i * 50],
        [240, 30 + i * 50],
        30,
        tinted(TILE_GROUND, i % 2 ? [0.9, 0.89, 0.87] : [1.08, 1.08, 1.06]),
        0.22,
        40 + i,
        6,
      );
  });
}

/** Paper grain. It is multiplied over the finished picture. */
export function paintPaper() {
  return canvas(256, 256, (pen) => {
    pen.fillStyle = "#fdf7e8";
    pen.fillRect(0, 0, 256, 256);
    const random = randomFrom(77);
    for (let i = 0; i < 5200; i++) {
      const v = Math.floor(234 + random() * 20);
      pen.fillStyle = `rgb(${v},${v - 3},${v - 11})`;
      pen.fillRect(random() * 256, random() * 256, 1 + random(), 1 + random() * 0.6);
    }
    pen.strokeStyle = "rgba(150,130,110,.07)";
    for (let i = 0; i < 60; i++) {
      const [x, y] = [random() * 256, random() * 256];
      pen.beginPath();
      pen.moveTo(x, y);
      pen.lineTo(x + random() * 18 - 9, y + random() * 18 - 9);
      pen.stroke();
    }
  });
}

/* ---------- Terrace ---------- */

/** Courses of old masonry for the terrace wall. It repeats from side to side. */
export function* paintWall(pen: Pen): Painting {
  const [width, height] = [1024, 256];
  pen.fillStyle = "#a2937a";
  pen.fillRect(0, 0, width, height);
  const random = randomFrom(8);
  const tones = ["#b8a888", "#aa9c80", "#c0ae8a", "#9f957f"];
  for (let row = 0; row < 3; row++) {
    const y = row * 85;
    let left = row % 2 ? -60 : 0;
    while (left < width) {
      const right = Math.min(width + 40, left + 90 + random() * 80);
      wash(
        pen,
        [
          [left + 4, y + 5],
          [right - 4, y + 5],
          [right - 4, y + 81],
          [left + 4, y + 81],
        ],
        tones[Math.floor(random() * 4)] ?? "#b8a888",
        Math.round(left) + row * 99 + 65,
        { amount: 5, step: 40, blooms: 2, rim: 6 },
      );
      left = right;
      yield;
    }
    brushLine(pen, `M0,${y + 3} L${width},${y + 3}`, 4, "#6d5e4b");
  }
  pen.globalAlpha = 0.35;
  pen.fillStyle = "#7d8659";
  for (let i = 0; i < 40; i++) {
    pen.beginPath();
    pen.ellipse(random() * width, random() * 40, 20 + random() * 30, 6 + random() * 10, 0, 0, 7);
    pen.fill();
  }
  pen.globalAlpha = 1;
}

interface Spot {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

const FLOOR = 1600;

/** Old flagstones with moss in the joints, one worn inlaid ring, and the shadows of the trees. */
export function* paintFloor(pen: Pen, size: number, spots: readonly Spot[]): Painting {
  pen.scale(size / FLOOR, size / FLOOR);
  pen.fillStyle = "#cdbb94";
  pen.fillRect(0, 0, FLOOR, FLOOR);
  washArea(pen, FLOOR, FLOOR, "#cdbb94", 4, { blooms: 46 });
  yield;
  const random = randomFrom(31);
  const row = 118;
  const tones = ["#dfcba0", "#d2ba8c", "#c6b793", "#e3cd9b", "#c8b088"];
  for (let j = 0; j * row < FLOOR; j++) {
    let left = -random() * 120;
    while (left < FLOOR) {
      const right = left + 130 + random() * 130;
      const y = j * row;
      const gap = 5;
      const corners: [Point, Point, Point, Point] = [
        [left + gap, y + gap + random() * 4],
        [right - gap, y + gap + random() * 4],
        [right - gap - random() * 4, y + row - gap],
        [left + gap + random() * 4, y + row - gap],
      ];
      const seed = Math.round(j * 37 + left) + 421;
      wash(pen, corners, tones[Math.floor(random() * 5)] ?? "#dfcba0", seed, {
        alpha: 0.8,
        step: 46,
        amount: 5,
        rim: 5,
        blooms: 2,
      });
      if (random() < 0.7) {
        const edge = rough(corners.slice(1), 4, j + 7, 30)[0]?.points.slice(0, -3) ?? [];
        brushLine(pen, [{ points: edge, closed: false }], 3.6, "#84725a");
      }
      if (random() < 0.14)
        brushLine(
          pen,
          `M${left + 30},${y + 30} L${left + 56},${y + 52} L${left + 50},${y + 72} L${left + 84},${y + 94}`,
          3,
          "#8d7a60",
        );
      left = right;
      yield;
    }
  }
  pen.globalAlpha = 0.3;
  for (let i = 0; i < 70; i++) {
    const x = random() * FLOOR;
    const y = Math.round(random() * 13) * row;
    if (Math.hypot(x - 800, y - 800) < 430) continue;
    pen.fillStyle = i % 2 ? "#7e8a5c" : "#94986a";
    for (let k = 0; k < 6; k++) {
      pen.beginPath();
      pen.ellipse(
        x + (random() - 0.5) * 90,
        y + (random() - 0.5) * 14,
        14 + random() * 22,
        5 + random() * 6,
        0,
        0,
        7,
      );
      pen.fill();
    }
  }
  pen.globalAlpha = 1;
  yield;
  /* the ring is broken where feet have worn it away */
  for (const [radius, width, alpha] of [
    [610, 30, 0.5],
    [575, 10, 0.55],
  ] as const) {
    pen.globalAlpha = alpha;
    for (let k = 0; k < 14; k++) {
      const from = k * 0.449 + random() * 0.05;
      const to = from + 0.449 * (0.55 + random() * 0.42);
      const points = Array.from({ length: 13 }, (_, s): Point => {
        const angle = from + ((to - from) * s) / 12;
        return [800 + Math.cos(angle) * radius, 800 + Math.sin(angle) * radius];
      });
      brushLine(pen, [{ points, closed: false }], width, "#8f7f68");
    }
    pen.globalAlpha = 1;
    yield;
  }
  const leaves = ["#b8713f", "#c99346", "#8d8a55"];
  for (let i = 0; i < 26; i++) {
    pen.save();
    pen.translate(random() * 1500, random() * 1500);
    pen.rotate(random() * 3);
    pen.globalAlpha = 0.65;
    pen.fillStyle = leaves[i % 3] ?? "#b8713f";
    pen.beginPath();
    pen.ellipse(0, 0, 9, 4, 0, 0, 7);
    pen.fill();
    pen.restore();
  }
  pen.globalAlpha = 0.42;
  pen.fillStyle = "#7f715f";
  for (const { x, y, rx, ry } of spots) {
    const shape = oval(x * FLOOR, y * FLOOR, rx * FLOOR, ry * FLOOR, 30)[0]?.points ?? [];
    trace(pen, rough(shape, 6, 3, 20));
    pen.fill();
  }
  pen.globalAlpha = 1;
}

/* ---------- Element atlas ---------- */

export const atlasCanvas = () => canvas(ATLAS_SIZE, ATLAS_SIZE, () => undefined);

function inCell(
  pen: Pen,
  cell: AtlasCell,
  kind: ElementKind | undefined,
  draw: (width: number, height: number) => void,
) {
  const { x, y, width, height } = atlasCell(cell, kind);
  pen.save();
  pen.translate(x, y);
  pen.beginPath();
  pen.rect(0, 0, width, height);
  pen.clip();
  draw(width, height);
  pen.restore();
}

/** Card back, place, carved band and disc of one element. */
export function* paintAtlas(target: HTMLCanvasElement, kind: ElementKind): Painting {
  const pen = penOf(target);
  if (!pen) return;
  const { surface, slot } = ELEMENT_COLORS[kind];
  const seed = kind.length;
  const ground = (width: number, height: number, offset: number, blooms: number) => {
    pen.fillStyle = surface;
    pen.fillRect(0, 0, width, height);
    washArea(pen, width, height, surface, offset, { blooms });
  };
  inCell(pen, "back", kind, (width, height) => {
    ground(width, height, seed * 7, 16);
    dryStroke(pen, [20, 60], [170, 40], 40, "#ffffff", 0.12, 5, 5);
    dryStroke(pen, [60, height - 50], [width - 10, height - 76], 40, "#000000", 0.06, 8, -4);
    brushLine(pen, "M22,26 L234,22 L236,316 L20,318Z", 6, CREAM);
    symbol(pen, kind, width / 2 + 3, height / 2 + 5, 150, slot);
    symbol(pen, kind, width / 2, height / 2, 150, CREAM);
  });
  yield;
  inCell(pen, "slot", kind, (width, height) => {
    ground(width, height, seed + 40, 7);
    pen.scale(width / 110, height / 150);
    flat(pen, "M11,22 L99,21 L100,141 L10,142Z", slot, { line: 3 });
    symbol(pen, kind, 55, 82, 52, surface, 0.55);
  });
  yield;
  inCell(pen, "band", kind, (width, height) => {
    ground(width, height, seed + 20, 8);
    dryStroke(pen, [0, height * 0.75], [width, height * 0.8], 34, "#000000", 0.1, 4);
    const pitch = width / BAND_MOTIFS;
    for (let i = 0; i < BAND_MOTIFS; i++) {
      symbol(pen, kind, (i + 0.5) * pitch, height / 2, 64, CREAM);
      if (!i) continue;
      const x = i * pitch;
      brushLine(
        pen,
        `M${x},${height * 0.32} L${x + 7},${height / 2} L${x},${height * 0.68} L${x - 7},${height / 2}Z`,
        3.4,
        CREAM,
      );
    }
    for (const y of [9, height - 9]) brushLine(pen, `M-60,${y} L${width + 60},${y}`, 7);
  });
  inCell(pen, "disc", kind, (width, height) => {
    ground(width, height, 9, 6);
    symbol(pen, kind, width / 2, height / 2, width * 0.65, CREAM);
  });
}

/** A coin of four painted quarters, placed like the board. */
export function paintMedal(target: HTMLCanvasElement) {
  const pen = penOf(target);
  if (!pen) return;
  inCell(pen, "medal", undefined, (width) => {
    pen.scale(width / 160, width / 160);
    /* water and fire at the back, air and earth in front */
    ELEMENT_KINDS.forEach((kind, i) => {
      const right = i % 2;
      const front = i < 2 ? 0 : 1;
      pen.fillStyle = ELEMENT_COLORS[kind].surface;
      pen.fillRect(right * 80, front * 80, 80, 80);
      symbol(pen, kind, right ? 112 : 48, front ? 112 : 50, 46, CREAM);
    });
    pen.fillStyle = PLAYER_WOOD.trim;
    pen.fillRect(76, 0, 8, 160);
    pen.fillRect(0, 76, 160, 8);
  });
}

/* ---------- Cutouts ---------- */

/** A tree that grew against the wind: leaning trunk, flat needle pads. */
export function paintPine(seed: number, scale: number) {
  return canvas(640 * scale, 600 * scale, (pen) => {
    pen.scale(scale, scale);
    const random = randomFrom(seed);
    flat(
      pen,
      "M196,594 C214,520 188,468 222,408 C258,346 330,322 372,250 L390,258 C366,344 300,372 270,428 C250,474 274,540 290,594 C262,584 224,584 196,594Z",
      "#7b5a46",
      {
        line: 7,
        shadow: "M250,300 L420,240 L420,600 L236,600 C262,520 220,470 250,300Z",
        shadowTint: [0.74, 0.72, 0.76],
      },
    );
    brushLine(pen, "M270,400 C330,392 390,392 452,364", 13, "#6b4d3d");
    brushLine(pen, "M224,436 C180,410 150,400 110,398", 11, "#6b4d3d");
    const pad = (cx: number, cy: number, w: number, h: number, color: string) => {
      const points: Point[] = [];
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        points.push([
          cx - w + u * 2 * w,
          cy - h * Math.sin(Math.PI * (0.06 + u * 0.88)) ** 0.7 * (0.8 + random() * 0.35),
        ]);
      }
      for (let i = 12; i >= 0; i--)
        points.push([cx - w + (i / 12) * 2 * w, cy + (i % 2 ? h * 0.2 : h * 0.02)]);
      wash(pen, points, color, seed + cx, { amount: 8, step: 26, blooms: 4, rim: 6 });
      pen.save();
      trace(pen, polygon(points));
      pen.clip();
      pen.globalAlpha = 0.55;
      for (let i = 0; i < 26; i++) {
        const x = cx - w + random() * 2 * w;
        const y = cy - h * random() * 0.9;
        brushLine(
          pen,
          `M${x},${y} L${x + 18 + random() * 16},${y - 5 - random() * 8}`,
          4,
          tinted(color, i % 3 ? [0.72, 0.76, 0.78] : [1.18, 1.14, 1.04]),
        );
      }
      pen.restore();
      for (let i = 0; i < 6; i++) {
        const x = cx - w + ((i + 0.3) / 6) * 2 * w;
        brushLine(
          pen,
          `M${x},${cy + h * 0.12} Q${x + 20},${cy + h * 0.26} ${x + w * 0.26},${cy + h * 0.06}`,
          4.4,
        );
      }
      brushLine(
        pen,
        `M${cx - w * 0.9},${cy - h * 0.3} Q${cx - w * 0.4},${cy - h * 1.12} ${cx + w * 0.3},${cy - h * 0.98}`,
        4.4,
      );
    };
    pad(104, 404, 86, 48, "#6f8560");
    pad(470, 370, 130, 58, "#657d5c");
    pad(300, 322, 104, 54, "#758a62");
    pad(446, 276, 150, 66, "#6c8460");
    pad(392, 196, 124, 62, "#7c9068");
  });
}

export function paintShrub() {
  return canvas(320, 180, (pen) => {
    const random = randomFrom(6);
    const tones = ["#8a8f5e", "#74814f", "#a89a5c", "#5f7048"];
    pen.globalAlpha = 0.9;
    for (let i = 0; i < 60; i++) {
      const u = random();
      const x = 30 + u * 260;
      const h = (60 + random() * 70) * Math.sin(Math.PI * (0.12 + u * 0.76));
      brushLine(
        pen,
        `M${x},172 Q${x + 6},${172 - h * 0.6} ${x + 16 + random() * 30},${172 - h}`,
        8,
        tones[i % 4],
      );
    }
  });
}
