import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
} from "three";
import { atlasUv, type AtlasCell } from "./atlas";
import { randomFrom } from "./brush";
import {
  boardMetrics,
  gridFor,
  placements,
  riserFor,
  RIVAL_GRID,
  RIVAL_SCALE,
} from "./layout";
import { BOWL_COLORS, STONE } from "./palette";
import { Solids, Strokes, type Paints } from "./solids";
import type { ElementKind } from "./symbols";
import type { BoardLayout } from "./types";

/**
 * An old stone terrace: eight sides, chipped corners and a masonry wall on sheer rock. Ported
 * from design/game-platform/04-painted-sky.html, a little narrower so the cards stay large.
 */
export const TERRACE = { halfWidth: 7.62, halfDepth: 9.05, z: -1.72 };
const SEGMENTS = 48;
const EIGHTH = Math.PI / 4;
const CORNER = 1.03;
const RAIL_INSET = 0.945;
/** The floor texture covers this many half sizes. */
const FLOOR_SPAN = 2.1;
const WALL_BOTTOM = -1.15;

type Loop = readonly (readonly [x: number, y: number, z: number])[];

/** Distance of an eight-sided outline from its center, as a share of the size. */
function octagon(angle: number) {
  const turn = (((angle + EIGHTH / 2) % EIGHTH) + EIGHTH) % EIGHTH;
  return (Math.cos(EIGHTH / 2) / Math.cos(turn - EIGHTH / 2)) * CORNER;
}

/** Whether a point lies on the floor, with some distance to the edge. */
export function isOnFloor(x: number, z: number, distance = 0) {
  const u = x / TERRACE.halfWidth;
  const v = (z - TERRACE.z) / TERRACE.halfDepth;
  const reach = octagon(Math.atan2(v, u)) - distance / TERRACE.halfWidth;
  /* the painted edge is up to 0.026 shorter than the plain outline */
  return Math.hypot(u, v) <= reach - 0.026;
}

/** Rim and rock, from top to bottom. The same seed as the design keeps its silhouette. */
const { rim, rock } = (() => {
  const random = randomFrom(17);
  const { halfWidth, halfDepth, z: middle } = TERRACE;
  const flatRim = Array.from({ length: SEGMENTS }, (_, i) => {
    const angle = (i / SEGMENTS) * Math.PI * 2;
    const reach = octagon(angle) * (1 + (random() - 0.5) * 0.012 - (i % 6 === 3 ? 0.02 : 0));
    return [Math.cos(angle) * halfWidth * reach, Math.sin(angle) * halfDepth * reach] as const;
  });
  const level = (scale: number, y: number): Loop =>
    flatRim.map(([x, z]) => [x * scale, y, z * scale + middle]);
  /* only every `every`th point is free, so the rock breaks into large faces */
  const broken = (scale: number, y: number, every: number, wobble: number): Loop => {
    const free = flatRim.map(
      ([x, z]) =>
        [
          x * scale * (1 + (random() - 0.5) * wobble),
          y + (random() - 0.5) * wobble * 4,
          z * scale * (1 + (random() - 0.5) * wobble) + middle,
        ] as const,
    );
    return free.map((point, i) => {
      const from = Math.floor(i / every) * every;
      const a = free[from] ?? point;
      const b = free[(from + every) % SEGMENTS] ?? point;
      const u = (i % every) / every;
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    });
  };
  return {
    rim: [level(1, 0), level(1.015, WALL_BOTTOM)],
    rock: [
      level(0.985, -0.9),
      broken(0.97, -2, 2, 0.05),
      broken(0.84, -3.2, 3, 0.1),
      broken(0.66, -4.4, 4, 0.16),
      broken(0.36, -5.4, 4, 0.24),
    ],
  };
})();

/** Joins loops of points into one skin. The texture runs along the loops. */
function skin(loops: readonly Loop[]): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  loops.slice(1).forEach((lower, level) => {
    const upper = loops[level];
    for (let i = 0; i < SEGMENTS; i++) {
      const next = (i + 1) % SEGMENTS;
      const [a, b, c, d] = [upper?.[i], upper?.[next], lower[i], lower[next]];
      if (!a || !b || !c || !d) continue;
      position.push(...a, ...b, ...c, ...b, ...d, ...c);
      const [left, right, top, bottom] = [i / 6, (i + 1) / 6, 1 - level, -level];
      uv.push(left, top, right, top, left, bottom, right, top, right, bottom, left, bottom);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

const matrix = (x: number, y: number, z: number, turn = 0) =>
  new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn),
    new Vector3(1, 1, 1),
  );

/* ---------- Things that stand on the terrace ---------- */

export interface Pillar {
  kind: ElementKind;
  x: number;
  z: number;
}

const BACK_PILLARS: Pillar[] = [
  { kind: "water", x: -5, z: -6.1 },
  { kind: "fire", x: 5, z: -6.1 },
];
const PILLARS: Record<BoardLayout, Pillar[]> = {
  desktop: [...BACK_PILLARS, { kind: "air", x: -5.9, z: 1 }, { kind: "earth", x: 5.9, z: 1 }],
  portrait: [...BACK_PILLARS, { kind: "air", x: -5.9, z: 1 }, { kind: "earth", x: 5.9, z: 1 }],
  landscape: [
    ...BACK_PILLARS,
    { kind: "air", x: -1.4, z: -7.4 },
    { kind: "earth", x: 6.1, z: -4.75 },
  ],
};
export const pillarsOf = (layout: BoardLayout): readonly Pillar[] => PILLARS[layout];
export const PILLAR_FOOT = 1.24;

/** Where the drawing of an element touches its bowl. */
export const BOWL_Y = 2.46;
const PILLAR_TOP = 4.1;

export type PropKind = "pineA" | "pineB" | "shrub" | "red" | "ochre";

/** A painted cutout that always faces the camera. */
export interface Prop {
  kind: PropKind;
  x: number;
  z: number;
  width: number;
  height: number;
  /** Where the foot is, from left to right. */
  foot: number;
}

const pine = (kind: "pineA" | "pineB", x: number, z: number, width: number, height: number) => ({
  kind,
  x,
  z,
  width,
  height,
  foot: 0.38,
});
const shrub = (x: number, z: number, width: number, height: number): Prop => ({
  kind: "shrub",
  x,
  z,
  width,
  height,
  foot: 0.5,
});
const STREAMERS: Prop[] = [
  { kind: "red", x: -3.4, z: -9.3, width: 2.9, height: 2.34, foot: 0.067 },
  { kind: "ochre", x: 6.7, z: -1.7, width: 2.7, height: 2.18, foot: 0.067 },
];
const DESKTOP_PROPS: Prop[] = [
  ...STREAMERS,
  pine("pineA", -5.8, -3.1, 3.1, 2.9),
  pine("pineB", 6, -2.9, 2.7, 2.5),
  shrub(-4.95, 4, 1.3, 0.7),
  shrub(5.15, 3.6, 1.2, 0.66),
  shrub(-6.5, -1.6, 1, 0.56),
  shrub(3.4, -9.4, 1.2, 0.66),
];
const PROPS: Record<BoardLayout, Prop[]> = {
  desktop: DESKTOP_PROPS,
  portrait: DESKTOP_PROPS,
  /* the boards stand side by side, so there is no room for the pines */
  landscape: [...STREAMERS, shrub(-3, 4.6, 1.3, 0.7), shrub(3.4, -9.4, 1.2, 0.66)],
};
export const propsOf = (layout: BoardLayout): readonly Prop[] => PROPS[layout];

/** Shadows of the cutouts, as shares of the floor texture. They are painted on the floor. */
export const FLOOR_SPOTS = DESKTOP_PROPS.filter(({ kind }) => kind !== "red" && kind !== "ochre").map(
  ({ x, z, width }) => ({
    x: (x + width * 0.14) / TERRACE.halfWidth / FLOOR_SPAN + 0.5,
    y: (z - TERRACE.z) / TERRACE.halfDepth / FLOOR_SPAN + 0.5,
    rx: (width * 0.36) / TERRACE.halfWidth / FLOOR_SPAN,
    ry: (width * 0.15) / TERRACE.halfDepth / FLOOR_SPAN,
  }),
);

/** Stone platform under the rival's board. */
export function platformOf(layout: BoardLayout) {
  const { rival } = placements(layout);
  const board = boardMetrics(RIVAL_GRID, 0);
  return {
    x: rival.x,
    z: rival.z,
    width: board.width * RIVAL_SCALE + 0.95,
    depth: board.depth * RIVAL_SCALE + 0.95,
    height: rival.y - 0.43,
  };
}

/** Points the camera keeps in view when it shows the whole place. */
export function terracePoints({ rock: withRock }: { rock: boolean }): Vector3[] {
  const every = (loop: Loop | undefined, step: number) =>
    (loop ?? []).filter((_, i) => i % step === 0).map(([x, y, z]) => new Vector3(x, y, z));
  return [
    ...every(rim[0], 1),
    /* the foot of the wall may touch the lower edge of the screen */
    ...every(rim[1], 1).map((point) => (withRock ? point : point.setY(WALL_BOTTOM / 2))),
    ...(withRock ? rock.slice(1, 4).flatMap((loop) => every(loop, 4)) : []),
    ...PILLARS.desktop.map(({ x, z }) => new Vector3(x, PILLAR_TOP, z)),
  ];
}

export interface TerraceMaterials {
  floor: MeshToonMaterial;
  wall: MeshToonMaterial;
}

/** The part that never changes: floor, wall and rock. */
export function buildTerrace(paints: Paints, materials: TerraceMaterials): Group {
  const group = new Group();
  const { halfWidth, halfDepth, z: middle } = TERRACE;
  const strokes = new Strokes();

  const outline = (rim[0] ?? []).map(([x, , z]) => new Vector2(x, -(z - middle)));
  const top = new ShapeGeometry(new Shape(outline));
  const uv = top.getAttribute("uv");
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      uv.getX(i) / halfWidth / FLOOR_SPAN + 0.5,
      uv.getY(i) / halfDepth / FLOOR_SPAN + 0.5,
    );
  top.rotateX(-Math.PI / 2);
  top.translate(0, 0, middle);
  strokes.add(top);
  const floor = new Mesh(top, materials.floor);
  floor.receiveShadow = true;

  const side = skin(rim);
  strokes.add(side, 24);
  group.add(floor, new Mesh(side, materials.wall), strokes.build(paints));

  const solids = new Solids();
  solids.add(skin(rock), { color: STONE.rock, angle: 18 });
  const under = solids.build(paints, "stone");
  /* the wall and the rock are in their own shade, as in the design */
  for (const part of under.children) part.castShadow = part.receiveShadow = false;
  group.add(under);
  return group;
}

/** A pillar with a shallow bowl. The drawing of its element stands inside the rim. */
function addPillar(solids: Solids, { kind, x, z }: Pillar) {
  const at = matrix(x, 0, z);
  const place = (width: number, height: number, sink: number, y: number) =>
    solids.block({ width, height, depth: width, sink }, { x, y, z }, STONE.mid);
  place(PILLAR_FOOT, 0.3, 0.06, 0.3);
  const shaft = new CylinderGeometry(0.35, 0.43, 1.8, 20);
  shaft.translate(0, 1.1, 0);
  solids.add(shaft, { color: STONE.light, at, ink: "hull" });
  const band = new CylinderGeometry(0.44, 0.44, 0.14, 20);
  band.translate(0, 1.83, 0);
  solids.add(band, { color: STONE.ochre, at, ink: "hull" });
  place(1.08, 0.22, 0, 2.2);
  const bowl = new LatheGeometry(
    [
      [0, 0],
      [0.3, 0],
      [0.42, 0.1],
      [0.56, 0.28],
      [0.6, 0.34],
      [0.52, 0.34],
      [0.46, 0.26],
    ].map(([r, y]) => new Vector2(r, y)),
    28,
  );
  bowl.translate(0, 2.16, 0);
  solids.add(bowl, { color: kind === "fire" ? STONE.ochre : STONE.light, at, ink: "hull" });
  const content = new CircleGeometry(0.5, 28);
  content.rotateX(-Math.PI / 2);
  content.translate(0, 2.45, 0);
  solids.add(content, { color: BOWL_COLORS[kind], at, ink: "none" });
  /* a carved drum with the motif, set into the shaft */
  const drum = new CylinderGeometry(0.33, 0.33, 0.12, 26);
  drum.rotateX(Math.PI / 2);
  drum.translate(0, 1.12, 0.42);
  solids.add(drum, { color: STONE.dark, at, ink: "hull" });
}

export interface RailingPart {
  kind: "post" | "panel";
  x: number;
  z: number;
  turn: number;
  length: number;
}

/** Ground the boards need, with the cloth of the turn and a little air. */
function boardGrounds(layout: BoardLayout) {
  const { player } = placements(layout);
  const { width, depth } = boardMetrics(gridFor(layout), riserFor(layout));
  const platform = platformOf(layout);
  return [
    { x: player.x, z: player.z, width: width + 1.3, depth: depth + 1.3 },
    { ...platform, width: platform.width + 0.8, depth: platform.depth + 0.8 },
  ];
}

/** A worn stone railing on every side but the front. It stops where a board needs the room. */
export function railingOf(layout: BoardLayout): RailingPart[] {
  const parts: RailingPart[] = [];
  const grounds = boardGrounds(layout);
  const isFree = (x: number, z: number) =>
    grounds.every(
      (ground) =>
        Math.abs(x - ground.x) > ground.width / 2 || Math.abs(z - ground.z) > ground.depth / 2,
    );
  const { halfWidth, halfDepth, z: middle } = TERRACE;
  const corner = (k: number) => {
    const angle = k * EIGHTH + EIGHTH / 2;
    const reach = CORNER * RAIL_INSET;
    return [
      Math.cos(angle) * halfWidth * reach,
      Math.sin(angle) * halfDepth * reach + middle,
    ] as const;
  };
  for (let edge = 0; edge < 8; edge++) {
    if (edge === 1) continue;
    const a = corner(edge);
    const b = corner(edge + 1);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const turn = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const count = Math.max(2, Math.round(length / 1.75));
    const at = (u: number) => ({ x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u });
    const free = Array.from({ length: count + 1 }, (_, i) => {
      const { x, z } = at(i / count);
      return isFree(x, z);
    });
    for (let i = 0; i < count; i++) {
      const isGap = (edge * 3 + i) % 11 === 7;
      if (!isGap && free[i] && free[i + 1])
        parts.push({ kind: "panel", ...at((i + 0.5) / count), turn, length: length / count });
      if (free[i]) parts.push({ kind: "post", ...at(i / count), turn, length: 0.24 });
    }
    /* the last post before the open front */
    if (edge === 0 && free[count]) parts.push({ kind: "post", ...at(1), turn, length: 0.24 });
  }
  return parts;
}

function addRailing(solids: Solids, layout: BoardLayout) {
  for (const { kind, x, z, turn, length } of railingOf(layout)) {
    const put = (geometry: BufferGeometry, y: number) =>
      solids.add(geometry, { color: STONE.light, at: matrix(x, y, z, turn) });
    if (kind === "panel") {
      put(new BoxGeometry(length - 0.27, 0.1, 0.15), 0.6);
      put(new BoxGeometry(length - 0.29, 0.3, 0.07), 0.3);
    } else {
      put(new BoxGeometry(length, 0.88, length), 0.38);
      put(new CylinderGeometry(0.04, 0.15, 0.2, 8), 0.91);
    }
  }
}

/** A textured cell of the element atlas on any flat geometry whose UVs go from 0 to 1. */
export function mapToCell(geometry: BufferGeometry, cell: AtlasCell, kind?: ElementKind) {
  const uv = geometry.getAttribute("uv");
  const { left, right, top, bottom } = atlasUv(cell, kind);
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, left + (right - left) * uv.getX(i), bottom + (top - bottom) * uv.getY(i));
  return geometry;
}

/** Railing, pillars and the rival's platform. They make room for the boards of each layout. */
export function buildFurniture(paints: Paints, atlas: MeshToonMaterial, layout: BoardLayout): Group {
  const solids = new Solids();
  const { x, z, width, depth, height } = platformOf(layout);
  const step = 0.42;
  solids.block(
    { width: width + step, height: height * 0.46, depth: depth + step, sink: 0.15 },
    { x, y: height * 0.46, z },
    STONE.mid,
  );
  solids.block(
    { width, height: height * 0.54, depth, sink: 0.15 },
    { x, y: height, z },
    STONE.mid,
  );
  addRailing(solids, layout);
  for (const pillar of pillarsOf(layout)) addPillar(solids, pillar);
  const group = solids.build(paints, "stone");
  for (const { kind, x: px, z: pz } of pillarsOf(layout)) {
    const face = mapToCell(new CircleGeometry(0.28, 26), "disc", kind);
    face.translate(px, 1.12, pz + 0.495);
    group.add(new Mesh(face, atlas));
  }
  return group;
}
