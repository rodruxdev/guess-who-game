import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  Path,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
} from "three";
import { boardMetrics, placements, RIVAL_GRID, RIVAL_SCALE } from "./layout";
import { randomFrom } from "./paint";
import { STONE } from "./palette";
import { Solids, type Paints } from "./solids";
import type { ElementKind } from "./symbols";
import { atlasUv, type AtlasCell } from "./textures";
import type { BoardLayout } from "./types";

/** A rounded slab of stone on a single thin stem, above the clouds. */
export const TERRACE = { halfWidth: 7.3, halfDepth: 8.3, z: -1.4, bend: 2.6 };
const SEGMENTS = 72;
const DIAL_TOP = 2.75;

function rimPoint(angle: number, scale = 1): [number, number] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const power = 2 / TERRACE.bend;
  return [
    Math.sign(c) * Math.abs(c) ** power * TERRACE.halfWidth * scale,
    Math.sign(s) * Math.abs(s) ** power * TERRACE.halfDepth * scale + TERRACE.z,
  ];
}

const matrix = (x: number, y: number, z: number, turn = 0, scale = 1) =>
  new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn),
    new Vector3(scale, scale, scale),
  );

/** Points the camera keeps in view when it shows the whole place. */
export function terracePoints({ stem }: { stem: boolean }): Vector3[] {
  const points: Vector3[] = [];
  for (let i = 0; i < 24; i++) {
    const [x, z] = rimPoint((i / 24) * Math.PI * 2);
    points.push(new Vector3(x, 0, z), new Vector3(x, -1.1, z));
    if (stem) points.push(new Vector3(x * 0.62, -3.4, z * 0.62));
  }
  for (const { x, z } of DIALS.desktop) points.push(new Vector3(x, DIAL_TOP, z));
  return points;
}

function rings(levels: { y: number; scale: number; wobble: number }[], segments: number) {
  const random = randomFrom(17);
  const loops = levels.map(({ y, scale, wobble }) =>
    Array.from({ length: segments }, (_, i) => {
      const [x, z] = rimPoint(
        (i / segments) * Math.PI * 2,
        scale * (1 + (random() - 0.5) * wobble),
      );
      return new Vector3(x, y + (random() - 0.5) * wobble * 3, z);
    }),
  );
  const position: number[] = [];
  for (let level = 0; level < loops.length - 1; level++)
    for (let i = 0; i < segments; i++) {
      const a = loops[level]?.[i];
      const b = loops[level]?.[(i + 1) % segments];
      const c = loops[level + 1]?.[i];
      const d = loops[level + 1]?.[(i + 1) % segments];
      if (!a || !b || !c || !d) continue;
      for (const p of [a, b, c, b, d, c]) position.push(p.x, p.y, p.z);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The part that never changes: floor, wall and stem. */
export function buildTerrace(paints: Paints, floor: MeshToonMaterial): Group {
  const group = new Group();
  const outline = Array.from({ length: SEGMENTS }, (_, i) => {
    const [x, z] = rimPoint((i / SEGMENTS) * Math.PI * 2);
    return new Vector2(x, -z);
  });
  const top = new ShapeGeometry(new Shape(outline));
  top.rotateX(-Math.PI / 2);
  const position = top.getAttribute("position");
  const uv = top.getAttribute("uv");
  const size = TERRACE.halfDepth * 2.05;
  for (let i = 0; i < position.count; i++)
    uv.setXY(
      i,
      position.getX(i) / size + 0.5,
      -(position.getZ(i) - TERRACE.z) / size + 0.5,
    );
  const floorMesh = new Mesh(top, floor);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  const solids = new Solids();
  solids.add(
    rings(
      [
        { y: 0, scale: 1, wobble: 0 },
        { y: -0.34, scale: 1.012, wobble: 0 },
        { y: -0.34, scale: 0.985, wobble: 0 },
        { y: -1.15, scale: 0.98, wobble: 0 },
      ],
      SEGMENTS,
    ),
    { color: STONE.mid },
  );
  solids.add(
    rings(
      [
        { y: -1.05, scale: 0.95, wobble: 0 },
        { y: -1.75, scale: 0.88, wobble: 0.05 },
        { y: -2.7, scale: 0.6, wobble: 0.12 },
        { y: -3.9, scale: 0.34, wobble: 0.14 },
        { y: -6.4, scale: 0.24, wobble: 0.16 },
        { y: -9.5, scale: 0.3, wobble: 0.12 },
      ],
      18,
    ),
    { color: STONE.rock },
  );
  /* joints between the stones of the wall */
  const course = (y: number) =>
    solids.line(
      Array.from({ length: SEGMENTS + 1 }, (_, i) => {
        const [x, z] = rimPoint((i / SEGMENTS) * Math.PI * 2, 0.985);
        return [x, y, z] as const;
      }),
    );
  course(-0.74);
  for (let i = 0; i < SEGMENTS; i++) {
    const [x, z] = rimPoint(((i + 0.5) / SEGMENTS) * Math.PI * 2, 0.985);
    const upper = i % 4 === 0;
    if (upper || i % 4 === 2)
      solids.line([
        [x, upper ? -0.36 : -0.74, z],
        [x, upper ? -0.74 : -1.14, z],
      ]);
  }
  group.add(solids.build(paints));
  return group;
}

/* ---------- Things that stand on the terrace ---------- */

interface Dial {
  kind: ElementKind;
  x: number;
  z: number;
}

const BACK_DIALS: Dial[] = [
  { kind: "water", x: -4.7, z: -7.1 },
  { kind: "fire", x: 4.7, z: -7.1 },
];

const DIALS: Record<BoardLayout, Dial[]> = {
  desktop: [...BACK_DIALS, { kind: "air", x: -5.6, z: 0.9 }, { kind: "earth", x: 5.6, z: 0.9 }],
  portrait: [...BACK_DIALS, { kind: "air", x: -5.3, z: -1.2 }, { kind: "earth", x: 5.3, z: -1.2 }],
  landscape: [
    ...BACK_DIALS,
    { kind: "air", x: -1.9, z: -7.6 },
    { kind: "earth", x: 1.9, z: -7.6 },
  ],
};

const TREES: Record<BoardLayout, [x: number, z: number, size: number][]> = {
  desktop: [
    [-5.75, -3.6, 1.1],
    [5.6, -4.2, 1.25],
    [5.75, -2.6, 0.75],
    [-5.1, 4.3, 0.62],
    [5.2, 4.1, 0.7],
  ],
  portrait: [
    [-5.6, -4, 1.1],
    [5.6, -4, 1.2],
    [-5, 3.8, 0.7],
    [5, 3.8, 0.7],
  ],
  landscape: [
    [-6, -4.6, 1.1],
    [5.7, -4.6, 1.2],
    [-5.2, 3.6, 0.7],
  ],
};

/** A stone ring on a foot. The painted disc of an element hangs in the middle. */
function addDial(solids: Solids, x: number, z: number, turn: number) {
  const at = (y: number, dz = 0) =>
    matrix(x + Math.sin(turn) * dz, y, z + Math.cos(turn) * dz, turn);
  solids.add(new CylinderGeometry(0.72, 0.8, 0.3, 8), {
    color: STONE.mid,
    at: at(0.12),
    ink: "both",
  });
  solids.add(new BoxGeometry(0.62, 0.9, 0.42), { color: STONE.dark, at: at(0.66), ink: "both" });
  const ring = new Shape();
  ring.absarc(0, 0, 0.92, 0, Math.PI * 2);
  const hole = new Path();
  hole.absarc(0, 0, 0.68, 0, Math.PI * 2, true);
  ring.holes.push(hole);
  const circle = new ExtrudeGeometry(ring, { depth: 0.34, bevelEnabled: false, curveSegments: 20 });
  circle.translate(0, 0, -0.17);
  solids.add(circle, { color: STONE.light, at: at(1.83), ink: "both" });
  for (const angle of [Math.PI / 4, (Math.PI * 3) / 4]) {
    const bar = new BoxGeometry(1.44, 0.07, 0.07);
    bar.rotateZ(angle);
    solids.add(bar, { color: STONE.dark, at: at(1.83, -0.06), ink: "none" });
  }
  const disc = new CylinderGeometry(0.55, 0.55, 0.14, 28);
  disc.rotateX(Math.PI / 2);
  solids.add(disc, { color: "#e0c591", at: at(1.83, 0.04), ink: "both" });
}

function addTree(solids: Solids, x: number, z: number, size: number, seed: number) {
  const random = randomFrom(seed);
  const at = matrix(x, 0, z, random() * 3, size);
  const pot = new LatheGeometry(
    [
      [0, 0.02],
      [0.34, 0.02],
      [0.5, 0.42],
      [0.58, 0.46],
      [0.56, 0.6],
      [0.42, 0.6],
      [0.4, 0.5],
      [0, 0.5],
    ].map(([r, y]) => new Vector2(r, y)),
    20,
  );
  solids.add(pot, { color: "#b7795b", at, ink: "both" });
  const trunk = new CylinderGeometry(0.055, 0.09, 1, 8);
  trunk.translate(0, 0.95, 0);
  solids.add(trunk, { color: "#7c5a48", at, ink: "hull" });
  for (const [dx, y, dz, r, color] of [
    [0, 1.72, 0, 0.62, "#7f9d74"],
    [-0.46, 1.46, 0.16, 0.42, "#6d8c69"],
    [0.44, 1.5, -0.1, 0.44, "#8dab7c"],
  ] as const) {
    const leaves = new IcosahedronGeometry(r, 3);
    leaves.scale(1, 0.82, 1);
    leaves.translate(dx, y, dz);
    leaves.computeVertexNormals();
    /* round shading instead of facets */
    const p = leaves.getAttribute("position");
    const n = leaves.getAttribute("normal");
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i) - dx, (p.getY(i) - y) / 0.67, p.getZ(i) - dz).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    solids.add(leaves, { color, at, ink: "hull" });
  }
}

/** A textured cell of the element atlas on any flat geometry whose UVs go from 0 to 1. */
export function mapToCell(geometry: BufferGeometry, cell: AtlasCell, kind: ElementKind) {
  const uv = geometry.getAttribute("uv");
  const { left, right, top, bottom } = atlasUv(cell, kind);
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, left + (right - left) * uv.getX(i), bottom + (top - bottom) * uv.getY(i));
  return geometry;
}

/** Low wall, dials, trees and the rival's step. They make room for the boards of each layout. */
export function buildFurniture(
  paints: Paints,
  atlas: MeshToonMaterial,
  layout: BoardLayout,
): Group {
  const solids = new Solids();
  const { rival } = placements(layout);
  const board = boardMetrics(RIVAL_GRID, 0);
  const step = {
    width: board.width * RIVAL_SCALE + 1,
    depth: board.depth * RIVAL_SCALE + 1,
  };
  for (const [grow, height] of [
    [0.5, (rival.y - 0.43) * 0.5],
    [0, rival.y - 0.43],
  ] as const) {
    const box = new BoxGeometry(step.width + grow, height + 0.1, step.depth + grow);
    box.translate(rival.x, height / 2 - 0.05, rival.z);
    solids.add(box, { color: grow ? STONE.dark : STONE.mid });
  }

  /* low wall of loose round-topped stones, open at the front */
  const random = randomFrom(33);
  const count = 46;
  for (let i = 0; i < count; i++) {
    const angle = ((i + 0.5) / count) * Math.PI * 2;
    const [x, z] = rimPoint(angle, 0.945);
    const [nx, nz] = rimPoint(angle + 0.05, 0.945);
    const clear =
      Math.abs(x - rival.x) > step.width / 2 + 0.4 || Math.abs(z - rival.z) > step.depth / 2 + 0.4;
    if (z > 3.6 || !clear || i % 9 === 4) continue;
    const width = 0.74 + random() * 0.16;
    const height = i % 3 === 0 ? 0.74 : 0.5 + random() * 0.08;
    const stone = new Shape();
    stone.moveTo(-width / 2, -0.1);
    stone.lineTo(width / 2, -0.1);
    stone.lineTo(width / 2, height - 0.2);
    stone.quadraticCurveTo(width / 2, height, width / 2 - 0.22, height);
    stone.lineTo(-width / 2 + 0.22, height);
    stone.quadraticCurveTo(-width / 2, height, -width / 2, height - 0.2);
    const block = new ExtrudeGeometry(stone, { depth: 0.32, bevelEnabled: false, curveSegments: 5 });
    block.translate(0, 0, -0.16);
    solids.add(block, {
      color: i % 3 === 0 ? STONE.light : STONE.mid,
      at: matrix(x, 0, z, -Math.atan2(nz - z, nx - x)),
      ink: "both",
    });
  }
  TREES[layout].forEach(([x, z, size], i) => addTree(solids, x, z, size, 50 + i));
  const dials = DIALS[layout].map((dial) => ({ ...dial, turn: -0.12 }));
  for (const { x, z, turn } of dials) addDial(solids, x, z, turn);

  const group = solids.build(paints);
  for (const { kind, x, z, turn } of dials) {
    const face = mapToCell(new CircleGeometry(0.5, 32), "disc", kind);
    face.translate(0, 0, 0.125);
    face.applyMatrix4(matrix(x, 1.83, z, turn));
    group.add(new Mesh(face, atlas));
  }
  return group;
}
