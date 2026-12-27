import {
  BackSide,
  BufferGeometry,
  Color,
  DataTexture,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  Vector3,
  type Texture,
} from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { INK } from "./palette";

/** Two flat tones: everything that faces the sun is lit, the rest is in shade. */
export function celRamp() {
  const ramp = new DataTexture(new Uint8Array([0, 0, 0, 0, 0, 255, 255, 255]), 8, 1, RedFormat);
  ramp.minFilter = ramp.magFilter = NearestFilter;
  ramp.needsUpdate = true;
  return ramp;
}

/** Materials shared by all solids. */
export interface Paints {
  solid: MeshToonMaterial;
  hull: MeshBasicMaterial;
  line: LineMaterial;
  dispose: () => void;
}

export function createPaints(brush: Texture, ramp: Texture): Paints {
  const solid = new MeshToonMaterial({
    map: brush,
    gradientMap: ramp,
    vertexColors: true,
    /* pushes the surfaces behind their own ink lines */
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2,
  });
  const hull = new MeshBasicMaterial({ color: INK, side: BackSide });
  const line = new LineMaterial({ color: INK, linewidth: 0.032, worldUnits: true });
  return {
    solid,
    hull,
    line,
    dispose() {
      solid.dispose();
      hull.dispose();
      line.dispose();
    },
  };
}

/** Grows a shape along its smoothed normals. Drawn from the inside, it becomes the ink outline. */
export function inflate(geometry: BufferGeometry, by: number): BufferGeometry {
  const grown = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const position = grown.getAttribute("position");
  const normal = grown.getAttribute("normal");
  const sums = new Map<string, Vector3>();
  const key = (i: number) =>
    [position.getX(i), position.getY(i), position.getZ(i)]
      .map((v) => Math.round(v * 1000))
      .join();
  const n = new Vector3();
  for (let i = 0; i < position.count; i++) {
    n.fromBufferAttribute(normal, i);
    const sum = sums.get(key(i));
    if (sum) sum.add(n);
    else sums.set(key(i), n.clone());
  }
  const keys = Array.from({ length: position.count }, (_, i) => key(i));
  keys.forEach((k, i) => {
    n.copy(sums.get(k) ?? n).normalize();
    position.setXYZ(
      i,
      position.getX(i) + n.x * by,
      position.getY(i) + n.y * by,
      position.getZ(i) + n.z * by,
    );
  });
  return grown;
}

interface SolidOptions {
  color: string;
  at?: Matrix4;
  /** Lines on hard edges, an outline around round shapes, or both. */
  ink?: "edges" | "hull" | "both" | "none";
}

/** Collects many shapes and turns them into one solid, one outline and one set of lines. */
export class Solids {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly uv: number[] = [];
  private readonly hull: number[] = [];
  private readonly lines: number[] = [];

  /** Takes ownership of the geometry. */
  add(geometry: BufferGeometry, { color, at, ink = "edges" }: SolidOptions) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (at) flat.applyMatrix4(at);
    const position = flat.getAttribute("position");
    const normal = flat.getAttribute("normal");
    const tint = new Color(color);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      /* every triangle takes the brush tile from the side it faces */
      const first = i - (i % 3);
      const nx = Math.abs(normal.getX(first));
      const ny = Math.abs(normal.getY(first));
      const nz = Math.abs(normal.getZ(first));
      this.position.push(x, y, z);
      this.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.color.push(tint.r, tint.g, tint.b);
      if (ny > nx && ny > nz) this.uv.push(x * 0.24, z * 0.24);
      else if (nx > nz) this.uv.push(z * 0.24, y * 0.24);
      else this.uv.push(x * 0.24, y * 0.24);
    }
    if (ink === "edges" || ink === "both") {
      const edges = new EdgesGeometry(flat, 32);
      this.lines.push(...edges.getAttribute("position").array);
      edges.dispose();
    }
    if (ink === "hull" || ink === "both") {
      const grown = inflate(flat, 0.024);
      this.hull.push(...grown.getAttribute("position").array);
      grown.dispose();
    }
    if (flat !== geometry) flat.dispose();
    geometry.dispose();
  }

  line(points: readonly (readonly [number, number, number])[]) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (a && b) this.lines.push(...a, ...b);
    }
  }

  build(paints: Paints, { shadows = true } = {}): Group {
    const group = new Group();
    const solid = new BufferGeometry();
    solid.setAttribute("position", new Float32BufferAttribute(this.position, 3));
    solid.setAttribute("normal", new Float32BufferAttribute(this.normal, 3));
    solid.setAttribute("color", new Float32BufferAttribute(this.color, 3));
    solid.setAttribute("uv", new Float32BufferAttribute(this.uv, 2));
    const mesh = new Mesh(solid, paints.solid);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (this.hull.length) {
      const hull = new BufferGeometry();
      hull.setAttribute("position", new Float32BufferAttribute(this.hull, 3));
      group.add(new Mesh(hull, paints.hull));
    }
    if (this.lines.length)
      group.add(
        new LineSegments2(new LineSegmentsGeometry().setPositions(this.lines), paints.line),
      );
    return group;
  }
}

/** Frees the geometry of a group. Materials belong to whoever made them. */
export function disposeGeometry(group: Group) {
  group.traverse((object) => {
    if (object instanceof Mesh) (object.geometry as BufferGeometry).dispose();
  });
  group.removeFromParent();
}
