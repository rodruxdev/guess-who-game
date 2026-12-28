import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Texture,
} from "three";
import { INK } from "./palette";

/** Three flat tones and nothing between them. */
export function celRamp() {
  const tones = [...Array<number>(9).fill(0), 140, 140, ...Array<number>(5).fill(255)];
  const ramp = new DataTexture(new Uint8Array(tones), 16, 1, RedFormat);
  ramp.minFilter = ramp.magFilter = NearestFilter;
  ramp.needsUpdate = true;
  return ramp;
}

/** Ground tone of the wood and stone tiles. It leaves room for strokes lighter than the wood. */
export const TILE_GROUND = "#cccccc";

/** Materials shared by all solids. */
export interface Paints {
  wood: MeshToonMaterial;
  stone: MeshToonMaterial;
  /** Outline around rounded shapes: the solid again, a little larger and seen from the inside. */
  hull: ShaderMaterial;
  /** Pen strokes along hard edges. */
  stroke: ShaderMaterial;
  /** Ink widths are measured in pixels, so they need the size of the drawing. */
  setScreen: (width: number, height: number, pixelRatio: number) => void;
  dispose: () => void;
}

const HULL_VERTEX = /* glsl */ `
attribute vec3 smoothNormal;
uniform vec2 screen;
uniform float dpr;
float wobble(vec3 p) { return .86 + .24 * sin(p.x * 5.1 + p.y * 3.7 + p.z * 4.3); }
void main() {
  vec4 local = vec4(position, 1.);
  vec3 outward = smoothNormal;
  #ifdef USE_INSTANCING
    local = instanceMatrix * local;
    outward = mat3(instanceMatrix) * outward;
  #endif
  vec4 p = projectionMatrix * modelViewMatrix * local;
  float unit = projectionMatrix[1][1] * screen.y * .5 / p.w;
  vec3 n = normalize(normalMatrix * outward);
  vec2 d = n.xy / max(length(n.xy), .5);
  float w = clamp(unit * .021 * wobble(position), dpr, 2.4 * dpr);
  p.xy += d * w * 2. / screen * p.w;
  gl_Position = p;
}`;

/* Every stroke knows the two faces it joins and fades out when both turn away, so no hidden
   line can shine through. */
const STROKE_VERTEX = /* glsl */ `
attribute vec3 other;
attribute float side;
attribute vec3 faceA;
attribute vec3 faceB;
uniform vec2 screen;
uniform float dpr;
void main() {
  vec4 a = modelViewMatrix * vec4(position, 1.);
  vec4 b = modelViewMatrix * vec4(other, 1.);
  vec3 view = -normalize(a.xyz);
  float facing = max(dot(normalize(normalMatrix * faceA), view), dot(normalize(normalMatrix * faceB), view));
  a.xyz += view * .018;
  b.xyz += view * .018;
  vec4 p = projectionMatrix * a;
  vec4 q = projectionMatrix * b;
  vec2 d = (q.xy / q.w - p.xy / p.w) * screen;
  float l = length(d);
  d = l > .001 ? d / l : vec2(1., 0.);
  float unit = projectionMatrix[1][1] * screen.y * .5 / p.w;
  float w = clamp(unit * .024 * (1. + .42 * sin(position.x * 2.3 + position.y * 3.1 + position.z * 1.9)), dpr, 2.5 * dpr) * smoothstep(0., .012, facing);
  vec2 n = vec2(-d.y, d.x) * side - d * .45;
  p.xy += n * w / screen * p.w;
  gl_Position = p;
}`;

const INK_FRAGMENT = /* glsl */ `
uniform vec3 ink;
void main() { gl_FragColor = linearToOutputTexel(vec4(ink, 1.)); }`;

export function createPaints(tiles: { wood: Texture; stone: Texture }, ramp: Texture): Paints {
  const solid = (map: Texture) =>
    new MeshToonMaterial({ map, gradientMap: ramp, vertexColors: true });
  const wood = solid(tiles.wood);
  const stone = solid(tiles.stone);
  const uniforms = {
    screen: { value: new Vector2(1, 1) },
    dpr: { value: 1 },
    ink: { value: new Color(INK) },
  };
  const ink = (vertexShader: string, side: typeof BackSide | typeof DoubleSide) => {
    const material = new ShaderMaterial({ vertexShader, fragmentShader: INK_FRAGMENT, side });
    /* the same objects in both, so one change reaches all lines */
    material.uniforms = uniforms;
    return material;
  };
  const hull = ink(HULL_VERTEX, BackSide);
  const stroke = ink(STROKE_VERTEX, DoubleSide);
  return {
    wood,
    stone,
    hull,
    stroke,
    setScreen(width, height, pixelRatio) {
      uniforms.screen.value.set(width * pixelRatio, height * pixelRatio);
      uniforms.dpr.value = pixelRatio;
    },
    dispose() {
      for (const material of [wood, stone, hull, stroke]) material.dispose();
    },
  };
}

/** Normals shared by all corners in the same place, so an outline has no gaps. */
export function smoothNormals(geometry: BufferGeometry): Float32BufferAttribute {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const sums = new Map<string, Vector3>();
  const keys = Array.from({ length: position.count }, (_, i) =>
    [position.getX(i), position.getY(i), position.getZ(i)].map((v) => Math.round(v * 500)).join(),
  );
  const n = new Vector3();
  keys.forEach((key, i) => {
    n.fromBufferAttribute(normal, i);
    const sum = sums.get(key);
    if (sum) sum.add(n);
    else sums.set(key, n.clone());
  });
  for (const sum of sums.values()) sum.normalize();
  const out = new Float32BufferAttribute(new Float32Array(position.count * 3), 3);
  keys.forEach((key, i) => {
    const sum = sums.get(key);
    if (sum) out.setXYZ(i, sum.x, sum.y, sum.z);
  });
  return out;
}

const STROKE_LENGTH = 0.9;

/** Collects pen strokes along the hard edges of shapes. */
export class Strokes {
  private readonly position: number[] = [];
  private readonly other: number[] = [];
  private readonly side: number[] = [];
  private readonly faceA: number[] = [];
  private readonly faceB: number[] = [];
  private readonly index: number[] = [];

  /** Adds the edges where two faces meet at more than `angle` degrees, and all open edges. */
  add(geometry: BufferGeometry, angle = 28) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const position = flat.getAttribute("position");
    const limit = Math.cos((angle * Math.PI) / 180);
    const edges = new Map<string, { a: Vector3; b: Vector3; faces: Vector3[] }>();
    const corner = (i: number) => new Vector3().fromBufferAttribute(position, i);
    const name = (v: Vector3) => v.toArray().map((c) => Math.round(c * 2000)).join();
    for (let i = 0; i < position.count; i += 3) {
      const [p, q, r] = [corner(i), corner(i + 1), corner(i + 2)];
      const face = q.clone().sub(p).cross(r.clone().sub(p));
      if (face.length() < 1e-7) continue;
      face.normalize();
      for (const [a, b] of [
        [p, q],
        [q, r],
        [r, p],
      ] as const) {
        const key = [name(a), name(b)].sort().join("|");
        const edge = edges.get(key);
        if (edge) edge.faces.push(face);
        else edges.set(key, { a, b, faces: [face] });
      }
    }
    for (const { a, b, faces } of edges.values()) {
      const [first, second = first] = faces;
      if (!first || !second || (faces.length > 1 && first.dot(second) > limit)) continue;
      const pieces = Math.max(1, Math.round(a.distanceTo(b) / STROKE_LENGTH));
      for (let i = 0; i < pieces; i++)
        this.stroke(
          a.clone().lerp(b, i / pieces),
          a.clone().lerp(b, (i + 1) / pieces),
          first,
          second,
        );
    }
    if (flat !== geometry) flat.dispose();
  }

  get isEmpty() {
    return this.index.length === 0;
  }

  build(paints: Paints): Mesh {
    const geometry = new BufferGeometry();
    for (const [name, values, size] of [
      ["position", this.position, 3],
      ["other", this.other, 3],
      ["side", this.side, 1],
      ["faceA", this.faceA, 3],
      ["faceB", this.faceB, 3],
    ] as const)
      geometry.setAttribute(name, new Float32BufferAttribute(values, size));
    geometry.setIndex(this.index);
    return new Mesh(geometry, paints.stroke);
  }

  private stroke(from: Vector3, to: Vector3, faceA: Vector3, faceB: Vector3) {
    const first = this.position.length / 3;
    for (const [at, other, side] of [
      [from, to, 1],
      [from, to, -1],
      [to, from, -1],
      [to, from, 1],
    ] as const) {
      this.position.push(at.x, at.y, at.z);
      this.other.push(other.x, other.y, other.z);
      this.side.push(side);
      this.faceA.push(faceA.x, faceA.y, faceA.z);
      this.faceB.push(faceB.x, faceB.y, faceB.z);
    }
    this.index.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
  }
}

interface SolidOptions {
  color: string;
  at?: Matrix4;
  /** Pen strokes on hard edges, or an outline around rounded shapes. */
  ink?: "edges" | "hull" | "none";
  /** Smallest angle between two faces that gets a stroke, in degrees. */
  angle?: number;
}

const GROUND_LEVEL = new Color(TILE_GROUND).r;

/** Collects many shapes and turns them into one solid, one outline and one set of strokes. */
export class Solids {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly uv: number[] = [];
  private readonly hull: number[] = [];
  private readonly hullNormal: number[] = [];
  private readonly strokes = new Strokes();

  /** Takes ownership of the geometry. */
  add(geometry: BufferGeometry, { color, at, ink = "edges", angle }: SolidOptions) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (at) flat.applyMatrix4(at);
    const position = flat.getAttribute("position");
    const normal = flat.getAttribute("normal");
    /* the tile under the color is gray, so the color makes up for it */
    const tint = new Color(color).multiplyScalar(1 / GROUND_LEVEL);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      this.position.push(x, y, z);
      this.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.color.push(tint.r, tint.g, tint.b);
      /* all corners of a triangle use the same side of the tile */
      const isLevel = Math.abs(normal.getY(i - (i % 3))) > 0.6;
      if (isLevel) this.uv.push(x * 0.16, z * 0.3);
      else this.uv.push((x + z) * 0.16, y * 0.3);
    }
    if (ink === "edges") this.strokes.add(flat, angle);
    if (ink === "hull") {
      this.hull.push(...position.array);
      this.hullNormal.push(...smoothNormals(flat).array);
    }
    if (flat !== geometry) flat.dispose();
    geometry.dispose();
  }

  /**
   * A box with its top at `y`. It goes `sink` deeper into what carries it, so no faces share a
   * plane, and its ink stops at the visible line of contact.
   */
  block(
    size: { width: number; height: number; depth: number; sink: number },
    at: { x: number; y: number; z: number },
    color: string,
  ) {
    const { width, height, depth, sink } = size;
    const solid = new BoxGeometry(width, height + sink, depth);
    solid.translate(at.x, at.y - (height + sink) / 2, at.z);
    this.add(solid, { color, ink: "none" });
    const visible = new BoxGeometry(width, height, depth);
    visible.translate(at.x, at.y - height / 2 + 0.004, at.z);
    this.strokes.add(visible);
    visible.dispose();
  }

  build(paints: Paints, surface: "wood" | "stone"): Group {
    const group = new Group();
    const solid = new BufferGeometry();
    solid.setAttribute("position", new Float32BufferAttribute(this.position, 3));
    solid.setAttribute("normal", new Float32BufferAttribute(this.normal, 3));
    solid.setAttribute("color", new Float32BufferAttribute(this.color, 3));
    solid.setAttribute("uv", new Float32BufferAttribute(this.uv, 2));
    const mesh = new Mesh(solid, paints[surface]);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    if (this.hull.length) {
      const hull = new BufferGeometry();
      hull.setAttribute("position", new Float32BufferAttribute(this.hull, 3));
      hull.setAttribute("smoothNormal", new Float32BufferAttribute(this.hullNormal, 3));
      group.add(new Mesh(hull, paints.hull));
    }
    if (!this.strokes.isEmpty) group.add(this.strokes.build(paints));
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
