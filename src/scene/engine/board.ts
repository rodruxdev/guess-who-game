import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  Path,
  PlaneGeometry,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector3,
} from "three";
import { BAND_MOTIFS } from "../paint/atlas";
import type { CardFaces } from "../paint/faces";
import type { HitCard } from "./hit";
import { MAX_ENLARGE } from "./interaction";
import {
  boardMetrics,
  CARD,
  CARD_COUNT,
  cellOf,
  SKIRT,
  type BoardMetrics,
  type Grid,
  type Placement,
} from "./layout";
import { fall, FALL_MS, GROW_MS, IMPACT, progress, RISE_MS, smooth, still, valueAt } from "./motion";
import type { Tween } from "./motion";
import { PLAYER_BLUE, RIVAL_ORANGE, TURN_CLOTH } from "../paint/palette";
import { disposeGeometry, smoothNormals, Solids, Strokes, type Paints } from "../paint/solids";
import { ELEMENT_KINDS, type ElementKind } from "../symbols/symbols";
import { mapToCell } from "./terrace";

const PLATE = 0.17;
const RIM = 0.055;

function roundedShape(width: number, height: number, radius: number) {
  const x = width / 2;
  const s = new Shape();
  s.moveTo(-x + radius, 0);
  s.lineTo(x - radius, 0);
  s.quadraticCurveTo(x, 0, x, radius);
  s.lineTo(x, height - radius);
  s.quadraticCurveTo(x, height, x - radius, height);
  s.lineTo(-x + radius, height);
  s.quadraticCurveTo(-x, height, -x, height - radius);
  s.lineTo(-x, radius);
  s.quadraticCurveTo(-x, 0, -x + radius, 0);
  return s;
}

/** Shapes shared by all 48 cards. The hinge is at the bottom, on the x axis. */
export interface CardShapes {
  body: BufferGeometry;
  /** Hollow frame that marks the place of a lowered card. */
  marker: BufferGeometry;
  face: BufferGeometry;
  backs: Record<ElementKind, BufferGeometry>;
  dispose: () => void;
}

/** The player reads the backs on lowered cards, and the rival's backs on standing ones. */
export function createCardShapes(readLying: boolean): CardShapes {
  const body = new ExtrudeGeometry(roundedShape(CARD.width, CARD.height, 0.075), {
    depth: CARD.thickness,
    bevelEnabled: false,
    curveSegments: 4,
  });
  body.translate(0, 0, -CARD.thickness / 2);
  /* the ink outline is the same solid, moved outward along these */
  body.setAttribute("smoothNormal", smoothNormals(body));
  const innerWidth = CARD.width - RIM * 2;
  const innerHeight = CARD.height - RIM * 2;
  const panel = () => {
    const geometry = new ShapeGeometry(roundedShape(innerWidth, innerHeight, 0.035), 4);
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, uv.getX(i) / innerWidth + 0.5, uv.getY(i) / innerHeight);
    /* a clear step above the wood, never in the same plane */
    geometry.translate(0, RIM, CARD.thickness / 2 + 0.008);
    return geometry;
  };
  const back = (kind: ElementKind) => {
    const geometry = panel();
    if (readLying) {
      const uv = geometry.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - uv.getX(i), 1 - uv.getY(i));
    }
    geometry.rotateY(Math.PI);
    return mapToCell(geometry, "back", kind);
  };
  const ring = roundedShape(CARD.width, CARD.height, 0.075);
  const hole = roundedShape(CARD.width - 0.16, CARD.height - 0.16, 0.03);
  ring.holes.push(new Path(hole.getPoints(4).map((p) => p.setY(p.y + 0.08))));
  const shapes = {
    body,
    marker: new ShapeGeometry(ring, 4),
    face: panel(),
    backs: {
      water: back("water"),
      fire: back("fire"),
      air: back("air"),
      earth: back("earth"),
    },
  };
  return {
    ...shapes,
    dispose() {
      for (const geometry of [
        shapes.body,
        shapes.marker,
        shapes.face,
        ...Object.values(shapes.backs),
      ])
        geometry.dispose();
    },
  };
}

export interface BoardMaterials {
  paints: Paints;
  atlas: MeshToonMaterial;
  backs: MeshBasicMaterial;
  card: MeshToonMaterial;
  blankFace: MeshBasicMaterial;
}

export interface BoardOptions {
  grid: Grid;
  riser: number;
  lean: number;
  scale: number;
  /** The rival's board is turned around, so the player sees it from behind. */
  turned: boolean;
  placement: Placement;
  wood: { frame: string; step: string; base: string; trim: string };
  quadrant: (position: number) => ElementKind;
  /** Without faces, the board shows no characters at all. */
  faces: CardFaces | null;
  materials: BoardMaterials;
  shapes: CardShapes;
}

interface CardState {
  down: boolean;
  angle: Tween;
  grow: Tween;
  /** The landing effect of the current fall is still to come. */
  landing: boolean;
}

const LYING = Math.PI / 2;
const X_AXIS = new Vector3(1, 0, 0);

/** The step toward the camera adds the rest, up to MAX_ENLARGE. */
const GROWTH = MAX_ENLARGE - 0.03;

/** One board: painted wood, places for the cards and 24 hinged cards. */
export class Board {
  readonly group = new Group();
  readonly metrics: BoardMetrics;
  readonly hitCards: HitCard[] = [];
  private readonly statics: Group;
  private readonly mat: Mesh<BufferGeometry, MeshToonMaterial>;
  private readonly matLines: Mesh;
  private readonly marker: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly bodies: InstancedMesh;
  private readonly hulls: InstancedMesh;
  private readonly backs = new Map<ElementKind, { mesh: InstancedMesh; positions: number[] }>();
  private readonly faces: Mesh[] = [];
  private readonly faceMaterials: MeshBasicMaterial[] = [];
  private readonly blanks: InstancedMesh | null = null;
  private readonly cards: CardState[];
  private readonly towardCamera = new Vector3();
  private enlarged: number | null = null;
  private stale = true;

  constructor(private readonly options: BoardOptions) {
    const { grid, riser, lean, scale, turned, placement, materials, shapes, faces } = options;
    this.metrics = boardMetrics(grid, riser);
    this.group.position.set(placement.x, placement.y, placement.z);
    this.group.scale.setScalar(scale);
    this.group.rotation.y = turned ? Math.PI : 0;

    this.statics = this.buildWood();
    this.group.add(this.statics);

    /* a painted cloth under the board. It lies there only during this side's turn */
    const cloth = new BoxGeometry(this.metrics.width + 0.92, 0.1, this.metrics.depth + 0.92);
    this.mat = new Mesh(
      cloth,
      new MeshToonMaterial({ color: TURN_CLOTH, gradientMap: materials.card.gradientMap }),
    );
    this.mat.position.y = -SKIRT - PLATE + 0.06;
    this.mat.receiveShadow = true;
    const edges = new Strokes();
    edges.add(cloth);
    this.matLines = edges.build(materials.paints);
    this.mat.add(this.matLines);
    this.group.add(this.mat);

    this.marker = new Mesh(shapes.marker, new MeshBasicMaterial({ color: PLAYER_BLUE }));
    this.marker.matrixAutoUpdate = false;
    this.marker.visible = false;
    this.group.add(this.marker);

    this.bodies = this.instances(shapes.body, materials.card);
    this.bodies.castShadow = true;
    this.hulls = this.instances(shapes.body, materials.paints.hull);
    for (const kind of ELEMENT_KINDS) {
      const positions = Array.from({ length: CARD_COUNT }, (_, i) => i).filter(
        (i) => options.quadrant(i) === kind,
      );
      const mesh = this.instances(shapes.backs[kind], materials.backs, positions.length);
      this.backs.set(kind, { mesh, positions });
    }
    if (faces)
      for (let i = 0; i < CARD_COUNT; i++) {
        const material = new MeshBasicMaterial({ map: faces.texture(i) });
        const mesh = new Mesh(shapes.face, material);
        mesh.matrixAutoUpdate = false;
        this.faceMaterials.push(material);
        this.faces.push(mesh);
        this.group.add(mesh);
      }
    else this.blanks = this.instances(shapes.face, materials.blankFace);

    this.cards = Array.from({ length: CARD_COUNT }, () => ({
      down: false,
      angle: still(-lean),
      grow: still(0),
      landing: false,
    }));
    this.group.updateMatrixWorld(true);
    for (let i = 0; i < CARD_COUNT; i++) {
      const world = (angle: number) =>
        this.cardMatrix(i, angle, 0, new Matrix4()).premultiply(this.group.matrixWorld);
      this.hitCards.push({ down: false, standing: world(-lean), lying: world(LYING) });
    }
    this.setFrames(null, null);
    this.setTurn(false);
  }

  /** Direction to the camera, so an enlarged card comes forward and not up. */
  setCamera(direction: Vector3) {
    this.towardCamera
      .copy(direction)
      .applyQuaternion(this.group.quaternion.clone().invert());
    if (this.enlarged !== null) this.stale = true;
  }

  setDown(position: number, down: boolean, now: number, animate: boolean, delay = 0) {
    const card = this.cards[position];
    const hit = this.hitCards[position];
    if (!card || !hit || card.down === down) return;
    card.down = hit.down = down;
    const to = down ? LYING : -this.options.lean;
    card.landing = down && animate;
    card.angle = animate
      ? {
          from: valueAt(card.angle, now),
          to,
          start: now + delay,
          duration: down ? FALL_MS : RISE_MS,
          ease: down ? fall : smooth,
        }
      : still(to);
    this.stale = true;
  }

  setEnlarged(position: number | null, now: number, animate: boolean) {
    if (position === this.enlarged) return;
    const change = (index: number | null, to: number) => {
      const card = index === null ? undefined : this.cards[index];
      if (!card) return;
      card.grow = animate
        ? { from: valueAt(card.grow, now), to, start: now, duration: GROW_MS, ease: smooth }
        : still(to);
    };
    change(this.enlarged, 0);
    change(position, 1);
    this.enlarged = position;
    this.stale = true;
  }

  /** Orange for the highlighted card, blue for the one with keyboard focus. */
  setFrames(highlighted: number | null, focused: number | null) {
    /* a lowered card can be hidden behind others, so its empty place is marked too */
    this.marker.visible = focused !== null && (this.cards[focused]?.down ?? false);
    if (focused !== null) {
      this.cardMatrix(focused, -this.options.lean, 0, this.marker.matrix);
      this.marker.matrixWorldNeedsUpdate = true;
    }
    const color = new Color();
    for (let i = 0; i < CARD_COUNT; i++) {
      color.set(
        i === focused
          ? PLAYER_BLUE
          : i === highlighted
            ? RIVAL_ORANGE
            : this.options.wood.frame,
      );
      this.bodies.setColorAt(i, color);
    }
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
  }

  setTurn(active: boolean) {
    this.mat.visible = active;
  }

  /** Moves the cards. Returns whether something still moves and which cards have just landed. */
  update(now: number): { moving: boolean; changed: boolean; landed: number[] } {
    const landed: number[] = [];
    let moving = false;
    this.cards.forEach((card, i) => {
      const u = progress(card.angle, now);
      if (u < 1 || progress(card.grow, now) < 1) moving = true;
      if (card.landing && u >= IMPACT) {
        card.landing = false;
        landed.push(i);
      }
    });
    const changed = moving || this.stale;
    /* one more pass after the last movement writes the exact end state */
    this.stale = moving;
    if (changed) this.writeMatrices(now);
    return { moving, changed, landed };
  }

  /** Middle of a lowered card, in the scene. */
  landingPoint(position: number): Vector3 {
    const matrix = this.hitCards[position]?.lying;
    const point = new Vector3(0, CARD.height * 0.5, 0);
    return matrix ? point.applyMatrix4(matrix) : point;
  }

  dispose() {
    disposeGeometry(this.statics);
    this.mat.geometry.dispose();
    this.matLines.geometry.dispose();
    this.mat.material.dispose();
    this.marker.material.dispose();
    for (const material of this.faceMaterials) material.dispose();
    this.bodies.dispose();
    this.hulls.dispose();
    this.blanks?.dispose();
    for (const { mesh } of this.backs.values()) mesh.dispose();
    this.group.removeFromParent();
  }

  private instances(
    geometry: BufferGeometry,
    material: InstancedMesh["material"],
    count = CARD_COUNT,
  ) {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  private cardMatrix(position: number, angle: number, grow: number, target: Matrix4) {
    const hinge = this.metrics.hinge(position);
    const { grid } = this.options;
    const across = cellOf(position, grid).col / (grid.cols - 1) - 0.5;
    const size = 1 + (GROWTH - 1) * grow;
    /* cards at the sides grow inward, so they stay on the screen */
    const at = new Vector3(
      hinge.x - across * CARD.width * (size - 1),
      hinge.y,
      hinge.z,
    ).addScaledVector(this.towardCamera, 0.75 * grow);
    return target.compose(
      at,
      new Quaternion().setFromAxisAngle(X_AXIS, angle),
      new Vector3(size, size, size),
    );
  }

  private writeMatrices(now: number) {
    const matrix = new Matrix4();
    const all: Matrix4[] = [];
    this.cards.forEach((card, i) => {
      this.cardMatrix(i, valueAt(card.angle, now), valueAt(card.grow, now), matrix);
      all.push(matrix.clone());
      this.bodies.setMatrixAt(i, matrix);
      this.hulls.setMatrixAt(i, matrix);
      this.blanks?.setMatrixAt(i, matrix);
      const face = this.faces[i];
      if (face) {
        face.matrix.copy(matrix);
        face.matrixWorldNeedsUpdate = true;
      }
    });
    for (const { mesh, positions } of this.backs.values()) {
      positions.forEach((position, slot) => {
        const own = all[position];
        if (own) mesh.setMatrixAt(slot, own);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const mesh of [this.bodies, this.hulls, this.blanks])
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
  }

  private buildWood(): Group {
    const { grid, riser, wood, quadrant, turned, materials } = this.options;
    const { width, depth, x, y, zBack, pitch, cross } = this.metrics;
    const solids = new Solids();
    const middle = grid.rows / 2;
    const front = depth / 2;

    /* stepped body, cut from its side view and sunk into the plate below */
    const side = new Shape();
    side.moveTo(-front, -SKIRT - 0.08);
    side.lineTo(-front, y(0));
    for (let row = 1; row < grid.rows; row++) {
      if (!riser) break;
      const z = zBack(row);
      side.lineTo(z, y(row - 1));
      side.lineTo(z, y(row));
    }
    side.lineTo(front, 0);
    side.lineTo(front, -SKIRT - 0.08);
    const body = new ExtrudeGeometry(side, { depth: width, bevelEnabled: false });
    body.rotateY(-Math.PI / 2);
    body.translate(width / 2, 0, 0);
    solids.add(body, { color: wood.step });
    const plate = new BoxGeometry(width + 0.5, PLATE, depth + 0.5);
    plate.translate(0, -SKIRT - PLATE / 2, 0);
    solids.add(plate, { color: wood.base });

    /* slim cross between the quadrants, with a boss in the middle. Its parts have different
       heights and ends, so none of their faces share a plane */
    const rail = (width: number, height: number, depth: number, bottom: number, z: number) =>
      solids.block(
        { width, height, depth, sink: 0.03 },
        { x: 0, y: bottom + height, z },
        wood.trim,
      );
    for (let row = 0; row < grid.rows; row++)
      rail(0.11, 0.055, pitch.z - 0.1, y(row), zBack(row) + pitch.z / 2 + 0.01);
    const crossing = zBack(middle) - cross.z / 2 - 0.02;
    rail(width - 0.3, 0.085, 0.1, y(middle - 1), crossing);
    const round = (radius: number, length: number, sides: number) =>
      new CylinderGeometry(radius, radius, length, sides);
    const boss = round(0.125, 0.16, 24);
    boss.translate(0, y(middle - 1) + 0.05, crossing);
    solids.add(boss, { color: wood.trim, ink: "hull" });
    /* a round medal in the middle of the carved edge that faces the player */
    const medal = { y: -SKIRT * 0.42, z: front + 0.04 };
    if (!turned) {
      const coin = round(SKIRT * 0.44, 0.1, 28);
      coin.rotateX(Math.PI / 2);
      coin.translate(0, medal.y, medal.z);
      solids.add(coin, { color: wood.trim, ink: "hull" });
    }

    const group = solids.build(materials.paints, "wood");

    /* the places for the cards, a clear step above the wood */
    const position: number[] = [];
    const normal: number[] = [];
    const uv: number[] = [];
    const quad = (geometry: BufferGeometry) => {
      const flat = geometry.toNonIndexed();
      position.push(...flat.getAttribute("position").array);
      normal.push(...flat.getAttribute("normal").array);
      uv.push(...flat.getAttribute("uv").array);
      geometry.dispose();
      flat.dispose();
    };
    const upright = turned ? Math.PI : 0;
    for (let i = 0; i < CARD_COUNT; i++) {
      const { col, row } = cellOf(i, grid);
      const place = new PlaneGeometry(pitch.x, pitch.z - 0.05);
      mapToCell(place, "slot", quadrant(i));
      place.rotateX(-Math.PI / 2);
      place.rotateY(upright);
      place.translate(x(col), y(row) + 0.018, zBack(row) + pitch.z / 2);
      quad(place);
    }
    if (!turned) {
      /* carved edge: one half for each front quadrant */
      const motifs = grid.cols / 2;
      const length = width / 2 - 0.42;
      for (const [sideways, kind] of [
        [-1, quadrant(CARD_COUNT - grid.cols)],
        [1, quadrant(CARD_COUNT - 1)],
      ] as const) {
        const band = new PlaneGeometry(length, SKIRT * 0.62);
        const uvs = band.getAttribute("uv");
        for (let i = 0; i < uvs.count; i++)
          uvs.setX(i, (uvs.getX(i) * (motifs - 0.06)) / BAND_MOTIFS + 0.03 / BAND_MOTIFS);
        mapToCell(band, "band", kind);
        band.translate(sideways * (length / 2 + 0.34), medal.y, front + 0.014);
        quad(band);
      }
      const coin = new CircleGeometry(SKIRT * 0.36, 28);
      mapToCell(coin, "medal");
      coin.translate(0, medal.y, medal.z + 0.058);
      quad(coin);
    }
    const places = new BufferGeometry();
    places.setAttribute("position", new Float32BufferAttribute(position, 3));
    places.setAttribute("normal", new Float32BufferAttribute(normal, 3));
    places.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    const mesh = new Mesh(places, materials.atlas);
    mesh.receiveShadow = true;
    group.add(mesh);
    return group;
  }
}
