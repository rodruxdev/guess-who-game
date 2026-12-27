import { Matrix4, Ray, Vector3 } from "three";
import { CARD } from "./layout";

export interface HitCard {
  down: boolean;
  standing: Matrix4;
  lying: Matrix4;
}

const inverse = new Matrix4();
const local = new Ray();
const point = new Vector3();
const REACH = 0.04;

function distanceTo(ray: Ray, matrix: Matrix4): number | null {
  local.copy(ray).applyMatrix4(inverse.copy(matrix).invert());
  if (Math.abs(local.direction.z) < 1e-6) return null;
  const t = -local.origin.z / local.direction.z;
  if (t <= 0) return null;
  local.at(t, point);
  const inside =
    Math.abs(point.x) <= CARD.width / 2 + REACH &&
    point.y >= -REACH &&
    point.y <= CARD.height + REACH;
  return inside ? point.applyMatrix4(matrix).distanceTo(ray.origin) : null;
}

/**
 * The card under the pointer. Every card has two fixed targets, standing and lying, so
 * neither the fall nor the enlarged card changes what the pointer hits. The empty place of a
 * lowered card also counts, but only when no other card is there.
 */
export function cardAt(ray: Ray, cards: readonly HitCard[]): number | null {
  const nearest = (matrixOf: (card: HitCard) => Matrix4 | null) => {
    let best: number | null = null;
    let bestDistance = Infinity;
    cards.forEach((card, position) => {
      const matrix = matrixOf(card);
      const distance = matrix && distanceTo(ray, matrix);
      if (distance !== null && distance < bestDistance) {
        best = position;
        bestDistance = distance;
      }
    });
    return best;
  };
  return (
    nearest((card) => (card.down ? card.lying : card.standing)) ??
    nearest((card) => (card.down ? card.standing : null))
  );
}
