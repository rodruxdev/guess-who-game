import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  boardMetrics,
  CARD,
  CARD_COUNT,
  gridFor,
  placements,
  PLAYER_LEAN,
  PLAYER_RISER,
} from "./layout";
import { terracePoints } from "./terrace";
import type { BoardLayout, CameraView, Insets } from "./types";
import { FOV, viewPose } from "./views";

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

function project(
  view: CameraView,
  layout: BoardLayout,
  [width, height]: readonly [number, number],
  insets = NONE,
) {
  const pose = viewPose({ view, layout, width, height, insets });
  const camera = new PerspectiveCamera(FOV, width / height, 1, 200);
  camera.position.copy(pose.position);
  camera.lookAt(pose.target);
  camera.updateMatrixWorld();
  const board = boardMetrics(gridFor(layout), PLAYER_RISER);
  const place = placements(layout).player;
  const toPixels = (p: Vector3) => {
    const q = p.clone().project(camera);
    return { x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * height };
  };
  /* point on the face of a standing card */
  const onCard = (position: number, x: number, up: number) => {
    const at = board.hinge(position);
    return toPixels(
      new Vector3(
        place.x + at.x + x,
        place.y + at.y + up * Math.cos(PLAYER_LEAN),
        place.z + at.z - up * Math.sin(PLAYER_LEAN),
      ),
    );
  };
  return { toPixels, onCard };
}

const SCREENS = [
  ["desktop", [1000, 900], 70],
  ["desktop", [840, 720], 57],
  ["portrait", [390, 844], 62],
  ["portrait", [360, 740], 56],
  ["landscape", [844, 390], 56],
  ["desktop", [768, 1024], 88],
] as const;

describe("game view", () => {
  it.each(SCREENS)("keeps %s cards at %j readable and on the screen", (layout, size, least) => {
    const { onCard } = project("game", layout, size);
    for (let i = 0; i < CARD_COUNT; i++) {
      const left = onCard(i, -CARD.width / 2, 0);
      const right = onCard(i, CARD.width / 2, 0);
      const top = onCard(i, 0, CARD.height);
      expect(right.x - left.x).toBeGreaterThanOrEqual(least);
      expect(left.x).toBeGreaterThan(0);
      expect(right.x).toBeLessThan(size[0]);
      expect(top.y).toBeGreaterThan(0);
      expect(left.y).toBeLessThan(size[1]);
    }
  });

  it("shows the whole terrace on desktop", () => {
    const { toPixels } = project("game", "desktop", [1000, 900]);
    for (const point of terracePoints({ stem: false })) {
      const { x, y } = toPixels(point);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1000);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(900);
    }
  });

  it("leaves the covered parts of the screen free", () => {
    const insets = { top: 60, right: 0, bottom: 70, left: 0 };
    const { onCard } = project("game", "portrait", [390, 844], insets);
    expect(onCard(0, 0, CARD.height).y).toBeGreaterThan(60);
    expect(onCard(23, 0, 0).y).toBeLessThan(844 - 70);
  });
});

describe("names", () => {
  const views: CameraView[] = ["home", "choose", "game"];
  it.each(SCREENS)("are never covered by the row in front on %s %j", (layout, size) => {
    const { cols } = gridFor(layout);
    for (const view of views) {
      const { onCard } = project(view, layout, size);
      for (let i = 0; i + cols < CARD_COUNT; i++)
        /* the name sits just above the lower rim */
        expect(onCard(i, 0, 0.09).y).toBeLessThan(onCard(i + cols, 0, CARD.height).y + 1);
    }
  });
});
