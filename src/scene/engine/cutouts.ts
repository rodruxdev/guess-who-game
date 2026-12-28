import {
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
  type PerspectiveCamera,
  type Texture,
} from "three";
import { BOWL_DRAWINGS } from "../paint/drawings";
import type { ElementKind } from "../symbols/symbols";
import { BOWL_Y, pillarsOf, propsOf, type PropKind } from "./terrace";
import type { BoardLayout } from "../types";

export type CutoutKind = ElementKind | PropKind;

interface Picture {
  material: MeshBasicMaterial;
  frames: Texture[];
}

interface Cutout {
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  at: Vector3;
  /** Step toward the camera, so a drawing stands in front of the rim of its bowl. */
  forward: number;
}

/** Not all drawings change in the same moment of their loop. */
const OFFSETS: Partial<Record<CutoutKind, number>> = { fire: 2, air: 4, earth: 6, ochre: 3 };
const BOWL_FORWARD = 0.33;
const PROP_FOOT = 0.02;

/** A flat picture whose foot is at the origin. */
function plane(width: number, height: number, footX: number, footY: number) {
  const geometry = new PlaneGeometry(width, height);
  geometry.translate((0.5 - footX) * width, (0.5 - footY) * height, 0);
  return geometry;
}

/** Painted pictures that stand on the terrace and always face the camera. */
export class Cutouts {
  readonly group = new Group();
  private readonly pictures = new Map<CutoutKind, Picture>();
  private items: Cutout[] = [];
  private layout: BoardLayout | null = null;
  private camera: PerspectiveCamera | null = null;

  /** Adds the next frame of a picture. The first one makes it appear. */
  add(kind: CutoutKind, frame: Texture): MeshBasicMaterial {
    const picture = this.pictures.get(kind);
    if (picture) {
      picture.frames.push(frame);
      return picture.material;
    }
    const material = new MeshBasicMaterial({ map: frame, transparent: true, depthWrite: false });
    this.pictures.set(kind, { material, frames: [frame] });
    if (this.layout) this.place(this.layout);
    return material;
  }

  tick(tick: number) {
    for (const [kind, { material, frames }] of this.pictures)
      material.map = frames[(tick + (OFFSETS[kind] ?? 0)) % frames.length] ?? null;
  }

  place(layout: BoardLayout) {
    this.layout = layout;
    this.clear();
    const put = (
      kind: CutoutKind,
      geometry: () => PlaneGeometry,
      at: Vector3,
      forward: number,
    ) => {
      const picture = this.pictures.get(kind);
      if (!picture) return;
      const mesh = new Mesh(geometry(), picture.material);
      mesh.renderOrder = 10;
      this.group.add(mesh);
      this.items.push({ mesh, at, forward });
    };
    for (const { kind, x, z } of pillarsOf(layout)) {
      const { size, foot } = BOWL_DRAWINGS[kind];
      put(kind, () => plane(...size, 0.5, foot), new Vector3(x, BOWL_Y, z), BOWL_FORWARD);
    }
    for (const { kind, x, z, width, height, foot } of propsOf(layout))
      put(kind, () => plane(width, height, foot, PROP_FOOT), new Vector3(x, -0.02, z), 0);
    if (this.camera) this.face(this.camera);
  }

  face(camera: PerspectiveCamera) {
    this.camera = camera;
    for (const { mesh, at, forward } of this.items) {
      mesh.quaternion.copy(camera.quaternion);
      mesh.position.copy(camera.position).sub(at).setLength(forward).add(at);
    }
  }

  dispose() {
    this.clear();
    for (const { material } of this.pictures.values()) material.dispose();
    this.pictures.clear();
  }

  private clear() {
    for (const { mesh } of this.items) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    this.items = [];
  }
}
