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
import type { BoardLayout, CameraView, Insets } from "../types";

/** A long lens keeps the painting flat and the back rows large. */
export const FOV = 20;

/** Where the camera stands, and how far the painted sky is moved for it. */
export interface ViewPose extends CameraPose {
  /** To the right and up, as shares of the size of a sheet at depth 1. */
  sky: { x: number; y: number };
}

/** How much larger than the screen a sheet is, and how much of it is above the top edge. */
const SHEET = { grow: 1.1, above: 0.045 };
/** How far the pointer slides a sheet at depth 1. */
const SWAY = { x: 0.022, y: 0.012 };

/**
 * Place of a square painted sheet, in pixels from the middle of the screen. Sheets hang from
 * the top edge, and near ones slide farther. A sheet at depth 0 never moves.
 */
export function skySheet(
  depth: number,
  shift: { x: number; y: number },
  sway: { x: number; y: number },
  width: number,
  height: number,
) {
  const size = Math.max(width, height) * SHEET.grow;
  const dx = (shift.x - sway.x * SWAY.x) * depth;
  const dy = (shift.y + sway.y * SWAY.y) * depth;
  return { size, x: dx * size, y: height / 2 - (0.5 - dy - SHEET.above) * size };
}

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
export function viewPose({ view, layout, width, height, insets }: ViewInput): ViewPose {
  const input = { fov: FOV, width, height, insets };
  const isDesktop = layout === "desktop";
  if (view === "home")
    return {
      ...frame({
        ...input,
        points: terracePoints({ rock: true }),
        /* phones have lower steps, so the camera looks from higher up to show every name */
        direction: new Vector3(-0.3, isDesktop ? 0.52 : 0.78, 1),
        margin: isDesktop ? 0.03 : layout === "portrait" ? 0.01 : -0.02,
      }),
      sky: { x: 0.02, y: isDesktop ? 0.02 : 0.04 },
    };
  if (view === "choose")
    return {
      ...frame({
        ...input,
        points: boardPoints(layout, "player", isDesktop ? 0.2 : 0.9),
        direction: isDesktop ? new Vector3(0.04, 0.95, 1) : new Vector3(0, 0.95, 1),
        margin: 0.005,
      }),
      sky: { x: -0.03, y: isDesktop ? 0.14 : 0.16 },
    };
  if (isDesktop && width >= height)
    return {
      ...frame({
        ...input,
        points: terracePoints({ rock: false }),
        direction: new Vector3(0, 0.82, 1),
        margin: 0.005,
      }),
      sky: { x: 0, y: 0.12 },
    };
  return {
    ...frame({
      ...input,
      points: [
        ...boardPoints(layout, "player", GAME_CROP[layout]),
        ...boardPoints(layout, "rival", 0),
      ],
      direction: new Vector3(0, layout === "portrait" ? 1.02 : 0.95, 1),
      margin: layout === "landscape" ? 0.015 : 0.002,
    }),
    sky: { x: 0, y: 0.14 },
  };
}
