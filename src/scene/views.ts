import { Vector3 } from "three";
import { frame, type CameraPose } from "./framing";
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
  SKIRT,
} from "./layout";
import { terracePoints } from "./terrace";
import type { BoardLayout, CameraView, Insets } from "./types";

/** A long lens keeps the painting flat and the back rows large. */
export const FOV = 20;

/** Corners of a board that must stay in view. `crop` leaves out part of the front edge. */
function boardPoints(layout: BoardLayout, owner: "player" | "rival", crop: number): Vector3[] {
  const own = owner === "player";
  const { width, depth, hinge } = boardMetrics(
    own ? gridFor(layout) : RIVAL_GRID,
    own ? riserFor(layout) : 0,
  );
  const lean = own ? PLAYER_LEAN : RIVAL_LEAN;
  const scale = own ? 1 : RIVAL_SCALE;
  const turn = own ? 1 : -1;
  const place = placements(layout)[owner];
  const half = width / 2 + 0.2;
  const points: Vector3[] = [];
  const both = (y: number, z: number) =>
    [-half, half].forEach((x) =>
      points.push(
        new Vector3(
          place.x + x * scale,
          place.y + y * scale,
          place.z + z * scale * turn,
        ),
      ),
    );
  for (const position of [0, CARD_COUNT - 1]) {
    const at = hinge(position);
    both(at.y + CARD.height * Math.cos(lean) + 0.06, at.z - CARD.height * Math.sin(lean));
  }
  both(crop ? 0 : -SKIRT, depth / 2 + 0.25 - crop);
  return points;
}

/** Part of the front edge that may leave the screen, so the cards can be larger. */
const GAME_CROP: Record<BoardLayout, number> = { desktop: 0.4, portrait: 1.05, landscape: 0.9 };

interface ViewInput {
  view: CameraView;
  layout: BoardLayout;
  width: number;
  height: number;
  insets: Insets;
}

/** Where the camera stands for each view, layout and screen size. */
export function viewPose({ view, layout, width, height, insets }: ViewInput): CameraPose {
  const input = { fov: FOV, width, height, insets };
  if (view === "home")
    return frame({
      ...input,
      points: terracePoints({ stem: true }),
      direction: new Vector3(-0.42, 0.83, 1),
      margin: 0.03,
    });
  if (view === "choose")
    return frame({
      ...input,
      points: boardPoints(layout, "player", layout === "desktop" ? 0.2 : 0.9),
      direction: new Vector3(layout === "desktop" ? 0.04 : 0, 0.95, 1),
      margin: 0.005,
    });
  if (layout === "desktop" && width >= height)
    return frame({
      ...input,
      points: terracePoints({ stem: false }),
      direction: new Vector3(0, 0.84, 1),
      margin: 0.02,
    });
  return frame({
    ...input,
    points: [
      ...boardPoints(layout, "player", GAME_CROP[layout]),
      ...boardPoints(layout, "rival", 0),
    ],
    direction: new Vector3(0, layout === "portrait" ? 1.02 : 0.95, 1),
    margin: layout === "landscape" ? 0.015 : 0.002,
  });
}
