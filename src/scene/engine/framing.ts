import { PerspectiveCamera, Vector3 } from "three";
import type { Insets } from "../types";

export interface CameraPose {
  position: Vector3;
  target: Vector3;
}

interface FrameInput {
  /** Everything that must be in view. */
  points: readonly Vector3[];
  /** From the target to the camera. */
  direction: Vector3;
  fov: number;
  width: number;
  height: number;
  insets: Insets;
  /** Free space around the points, as a share of the frame. */
  margin: number;
}

/** Finds the camera position that fits all points in the free part of the screen. */
export function frame({
  points,
  direction,
  fov,
  width,
  height,
  insets,
  margin,
}: FrameInput): CameraPose {
  const camera = new PerspectiveCamera(fov, width / height, 1, 500);
  const away = direction.clone().normalize();
  const target = new Vector3();
  for (const p of points) target.addScaledVector(p, 1 / points.length);
  const free = {
    width: Math.max(80, width - insets.left - insets.right) * (1 - margin),
    height: Math.max(80, height - insets.top - insets.bottom) * (1 - margin),
    /* center of the free part, from -1 to 1 */
    x: (insets.left - insets.right) / width,
    y: (insets.bottom - insets.top) / height,
  };
  let distance = 40;
  const q = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const place = () => {
    camera.position.copy(target).addScaledVector(away, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  };
  for (let step = 0; step < 30; step++) {
    place();
    const min = { x: Infinity, y: Infinity };
    const max = { x: -Infinity, y: -Infinity };
    for (const p of points) {
      q.copy(p).project(camera);
      min.x = Math.min(min.x, q.x);
      min.y = Math.min(min.y, q.y);
      max.x = Math.max(max.x, q.x);
      max.y = Math.max(max.y, q.y);
    }
    const halfHeight = Math.tan((fov * Math.PI) / 360) * distance;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    target
      .addScaledVector(right, (((min.x + max.x) / 2 - free.x) * halfHeight * width) / height)
      .addScaledVector(up, ((min.y + max.y) / 2 - free.y) * halfHeight);
    const scale = Math.max(
      ((max.x - min.x) * width) / 2 / free.width,
      ((max.y - min.y) * height) / 2 / free.height,
    );
    distance *= Math.min(1.6, Math.max(0.6, scale));
  }
  place();
  return { position: camera.position.clone(), target };
}
