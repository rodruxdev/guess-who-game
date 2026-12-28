import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  boardMetrics,
  CARD,
  CARD_COUNT,
  gridFor,
  placements,
  PLAYER_LEAN,
  riserFor,
  RIVAL_GRID,
  RIVAL_LEAN,
  RIVAL_SCALE,
} from "./layout";
import { terracePoints } from "./terrace";
import type { BoardLayout, CameraView, Insets } from "../types";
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
  const board = boardMetrics(gridFor(layout), riserFor(layout));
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
  const lying = (position: number, along: number) => {
    const at = board.hinge(position);
    return toPixels(new Vector3(place.x + at.x, place.y + at.y, place.z + at.z + along));
  };
  const theirs = boardMetrics(RIVAL_GRID, 0);
  const there = placements(layout).rival;
  const onRival = (position: number, up: number) => {
    const at = theirs.hinge(position);
    return toPixels(
      new Vector3(
        there.x - at.x * RIVAL_SCALE,
        there.y + (at.y + up * Math.cos(RIVAL_LEAN)) * RIVAL_SCALE,
        there.z - (at.z - up * Math.sin(RIVAL_LEAN)) * RIVAL_SCALE,
      ),
    ).y;
  };
  const rivalTop = (position: number) => onRival(position, CARD.height);
  const rivalBottom = (position: number) => onRival(position, 0);
  return { toPixels, onCard, lying, rivalTop, rivalBottom };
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
    for (const point of terracePoints({ rock: false })) {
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

describe("room between the boards", () => {
  /** Share of a lowered card that can be seen above the standing card in front of it. */
  const visible = (layout: BoardLayout, size: readonly [number, number], position: number) => {
    const { onCard, lying } = project("game", layout, size);
    const inFront = onCard(position + gridFor(layout).cols, 0, CARD.height).y;
    const far = lying(position, 0).y;
    return (inFront - far) / (lying(position, CARD.height).y - far);
  };

  it.each([
    [[970, 900], 0.33],
    [[858, 720], 0.33],
    [[768, 890], 0.42],
  ] as const)("shows enough of every lowered card at %j", (size, least) => {
    for (let i = 0; i < CARD_COUNT - 6; i++)
      expect(visible("desktop", size, i)).toBeGreaterThanOrEqual(least);
  });

  it.each([
    ["970 x 900", [970, 900]],
    ["858 x 720", [858, 720]],
    ["768 x 890", [768, 890]],
  ] as const)("never covers the rival's cards at %s", (_, size) => {
    const { onCard, rivalBottom } = project("game", "desktop", size);
    expect(rivalBottom(0)).toBeLessThanOrEqual(onCard(0, 0, CARD.height).y + 1);
  });

  it("shows part of the rival's third row on portrait phones", () => {
    const { onCard, rivalBottom, rivalTop } = project("game", "portrait", [390, 703]);
    const line = onCard(0, 0, CARD.height).y;
    /* seen from behind, positions 6 to 11 are the third row */
    expect((line - rivalTop(6)) / (rivalBottom(6) - rivalTop(6))).toBeGreaterThan(0.3);
  });

  /* back width, back height, front width and front height in pixels, before the boards moved */
  it.each([
    ["desktop", [970, 900], [69.5, 82.2, 74.7, 83]],
    ["desktop", [768, 890], [88.5, 101.2, 96.2, 99.8]],
    ["portrait", [390, 703], [62.2, 72.2, 69.7, 69.1]],
    ["portrait", [360, 599], [55.5, 64.7, 62.6, 61.9]],
  ] as const)("keeps %s cards at %j as large as before", (layout, size, before) => {
    const { onCard } = project("game", layout, size);
    const now = [0, CARD_COUNT - 1].flatMap((i) => [
      onCard(i, CARD.width / 2, 0).x - onCard(i, -CARD.width / 2, 0).x,
      onCard(i, 0, 0).y - onCard(i, 0, CARD.height).y,
    ]);
    before.forEach((least, i) => expect(now[i]).toBeGreaterThan(least - 0.4));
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
