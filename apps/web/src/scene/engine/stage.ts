import {
  AmbientLight,
  Color,
  DirectionalLight,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  MultiplyBlending,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Vector2,
  type CanvasTexture,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "three";
import { createAmbient } from "./ambient";
import { Board, createCardShapes, type BoardMaterials } from "./board";
import { Cutouts, type CutoutKind } from "./cutouts";
import { BOWL_DRAWINGS, LANDING_FRAMES, LANDINGS, paintFrame, streamer, type Drawing } from "../paint/drawings";
import { CardFaces } from "../paint/faces";
import { cardAt } from "./hit";
import { enlargedCard } from "./interaction";
import {
  gridFor,
  placements,
  PLAYER_LEAN,
  quadrantOf,
  riserFor,
  RIVAL_GRID,
  RIVAL_LEAN,
  RIVAL_SCALE,
  rivalQuadrantOf,
} from "./layout";
import { CAMERA_MS, EFFECT_MS, FADE_MS, smooth } from "./motion";
import { MAT, PLAYER_WOOD, RIVAL_WOOD } from "../paint/palette";
import { canvas, inChunks, penOf, type Painting, type Pen } from "../paint/paint";
import { paintSheet, SKY_SHEETS } from "../paint/sky";
import { celRamp, createPaints, disposeGeometry } from "../paint/solids";
import { loadSymbolFiles } from "../symbols/symbolFiles";
import { ELEMENT_KINDS, type ElementKind } from "../symbols/symbols";
import { buildFurniture, buildTerrace, FLOOR_SPOTS } from "./terrace";
import {
  atlasCanvas,
  paintAtlas,
  paintFloor,
  paintMedal,
  paintPaper,
  paintPine,
  paintShrub,
  paintStoneTile,
  paintWall,
  paintWoodTile,
  toTexture,
} from "../paint/textures";
import type { BoardProps, Insets, SceneQuality } from "../types";
import { FOV, skySheet, viewPose, type ViewPose } from "./views";

export type StageState = Pick<
  BoardProps,
  "cards" | "rivalCards" | "clickable" | "highlighted" | "turn" | "view" | "layout" | "reducedMotion"
> & { insets: Insets };

export interface StageContext {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** Asks for one more frame. */
  invalidate: () => void;
  quality: SceneQuality;
}

const RIVAL_STAGGER_MS = 90;
const SKY_FALLOFF = 34;
const STREAMERS = { red: streamer("#a65a40"), ochre: streamer("#c09a58") };

/** Distance of the farthest sky sheet behind the terrace, and between two sheets. */
const SKY_BEHIND = 32;
const SKY_STEP = 1;
const PAPER_TILE = 256;
/** Size and point of contact of a landing drawing. */
const LANDING = { width: 2.5, height: 2.29, foot: 0.14 };
const RIVAL_LANDING = 0.8;

interface Sprite {
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  frames: readonly Texture[];
  start: number;
}

interface SkyLayer {
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  depth: number;
  behind: number;
}

interface Travel {
  from: ViewPose;
  to: ViewPose;
  start: number;
}

/** Texture sizes. Picked once, so nothing changes during a game. */
const DETAIL = {
  high: { sky: 1024, floor: 1536, drawings: 0.8, trees: 0.8 },
  low: { sky: 640, floor: 1024, drawings: 0.55, trees: 0.5 },
} as const;

/** The whole 3D scene, without React. It draws nothing by itself: it only asks for frames. */
export class Stage {
  private readonly root = new Group();
  private readonly textures: Texture[] = [];
  private readonly materials: { dispose: () => void }[] = [];
  private readonly faces: CardFaces;
  private readonly sprites: Sprite[] = [];
  private readonly sky: SkyLayer[] = [];
  private readonly skyGroup = new Group();
  private readonly cutouts = new Cutouts();
  private readonly landings = new Map<ElementKind, Texture[]>();
  /** Materials that are still fading in, with the time they started. */
  private readonly fades = new Map<MeshBasicMaterial, number>();
  private paper: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null;
  private readonly ambient = createAmbient((tick) => {
    this.cutouts.tick(tick);
    this.context.invalidate();
  });
  private isVisible = true;
  /** Each part of the painting is made once. */
  private painted: Record<"scenery" | "motion", "no" | "started" | "yes"> = {
    scenery: "no",
    motion: "no",
  };
  private signal: AbortSignal | null = null;
  private readonly sun: DirectionalLight;
  private readonly raycaster = new Raycaster();
  private boardMaterials!: BoardMaterials;
  private shapes!: { player: ReturnType<typeof createCardShapes>; rival: ReturnType<typeof createCardShapes> };
  private terrace!: Group;
  private furniture: Group | null = null;
  private player!: Board;
  private rival!: Board;
  private state: StageState;
  private size = { width: 1, height: 1 };
  private pose: ViewPose | null = null;
  private travel: Travel | null = null;
  private pointer: Vector2 | null = null;
  private hovered: number | null = null;
  private focused: number | null = null;
  private sway = { x: 0, y: 0, toX: 0, toY: 0 };
  private built = false;
  /** Nothing may change while the shaders compile. The caller repeats its size and state after `build`. */
  private compiling = false;

  constructor(
    private readonly context: StageContext,
    state: StageState,
  ) {
    this.state = state;
    const { renderer, quality } = context;
    const anisotropy = Math.min(quality === "high" ? 8 : 2, renderer.capabilities.getMaxAnisotropy());
    this.faces = new CardFaces(anisotropy, context.invalidate);

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;

    /* shade plus sun add up to the plain painted color */
    const shade = new Color("#b9a8ae");
    const light = new Color(1 - shade.r, 1 - shade.g, 1 - shade.b);
    this.sun = new DirectionalLight(light, Math.PI);
    this.sun.position.set(-15, 17.5, 7.4);
    this.sun.target.position.set(0, 0, -1.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality === "high" ? 2048 : 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    const shadow = this.sun.shadow.camera;
    shadow.left = shadow.bottom = -11;
    shadow.right = shadow.top = 11;
    shadow.near = 1;
    shadow.far = 50;
    this.root.add(new AmbientLight(shade, Math.PI), this.sun, this.sun.target, this.cutouts.group);
  }

  /**
   * Paints and builds the board, the terrace and the open sky in short chunks. The rest of the
   * painting follows once the board can be seen. Resolves to false when it was cancelled.
   */
  async build(signal: AbortSignal): Promise<boolean> {
    const { renderer, scene, camera, quality } = this.context;
    this.signal = signal;
    await loadSymbolFiles();
    if (signal.aborted) return false;
    const detail = DETAIL[quality];
    const texture = (source: HTMLCanvasElement, repeat = false) =>
      this.texture(source, { repeat, slanted: true });
    const keep = <T extends { dispose: () => void }>(material: T): T => {
      this.materials.push(material);
      return material;
    };
    const ramp = celRamp();
    this.textures.push(ramp);
    const atlas = atlasCanvas();
    const wall = canvas(1024, 256, () => undefined);
    const floor = canvas(detail.floor, detail.floor, () => undefined);
    const toon = (map: Texture) => keep(new MeshToonMaterial({ map, gradientMap: ramp }));
    const painting = (source: HTMLCanvasElement, paint: (pen: Pen) => Painting) => () => {
      const pen = penOf(source);
      if (pen) return paint(pen);
    };
    const [air] = SKY_SHEETS;

    await inChunks(
      [
        () =>
          air &&
          paintSheet(air, detail.sky, (source) => {
            this.addSky(this.texture(source), 0);
          }),
        ...ELEMENT_KINDS.map((kind) => () => paintAtlas(atlas, kind)),
        () => paintMedal(atlas),
        painting(wall, paintWall),
        painting(floor, (pen) => paintFloor(pen, detail.floor, FLOOR_SPOTS)),
        ...ELEMENT_KINDS.map((kind) => () => {
          this.cutouts.add(kind, this.texture(paintFrame(BOWL_DRAWINGS[kind], 0, detail.drawings)));
        }),
        () => {
          const tiles = {
            wood: texture(paintWoodTile(), true),
            stone: texture(paintStoneTile(), true),
          };
          const paints = keep(createPaints(tiles, ramp));
          const atlasMap = texture(atlas);
          this.boardMaterials = {
            paints,
            atlas: toon(atlasMap),
            backs: keep(new MeshBasicMaterial({ map: atlasMap })),
            card: keep(new MeshToonMaterial({ gradientMap: ramp })),
            blankFace: keep(new MeshBasicMaterial({ color: MAT })),
          };
        },
        () => {
          this.terrace = buildTerrace(this.boardMaterials.paints, {
            floor: toon(texture(floor)),
            wall: toon(texture(wall, true)),
          });
          this.root.add(this.terrace);
        },
        () => {
          const grain = this.texture(paintPaper(), { repeat: true });
          grain.generateMipmaps = false;
          grain.minFilter = LinearFilter;
          this.paper = new Mesh(
            new PlaneGeometry(1, 1),
            keep(
              new MeshBasicMaterial({
                map: grain,
                transparent: true,
                premultipliedAlpha: true,
                blending: MultiplyBlending,
                depthTest: false,
                depthWrite: false,
              }),
            ),
          );
          this.paper.frustumCulled = false;
          this.paper.renderOrder = 100;
          this.skyGroup.add(this.paper);
        },
        () => {
          this.shapes = { player: createCardShapes(true), rival: createCardShapes(false) };
          for (let i = 0; i < 12; i++) {
            const geometry = new PlaneGeometry(LANDING.width, LANDING.height);
            geometry.translate(0, (0.5 - LANDING.foot) * LANDING.height, 0);
            const material = new MeshBasicMaterial({
              map: this.boardMaterials.atlas.map,
              transparent: true,
              depthTest: false,
              depthWrite: false,
            });
            const mesh = new Mesh(geometry, keep(material));
            mesh.visible = false;
            mesh.renderOrder = 20;
            this.root.add(mesh);
            this.sprites.push({ mesh, frames: [], start: 0 });
          }
        },
        ...Array.from({ length: this.state.cards.length }, (_, i) => () => {
          const card = this.state.cards[i];
          if (card) this.faces.set(i, card);
        }),
        () => this.buildBoards(),
      ],
      signal,
    );
    if (signal.aborted) return false;
    this.root.add(this.skyGroup);
    this.built = true;
    this.placeCamera(false);
    this.update(performance.now());
    this.compiling = true;
    /* three.js would wait for each shader to look for errors in it. Only needed while developing */
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    /* the browser compiles in the background while the textures are sent */
    const compiled = renderer.extensions.has("KHR_parallel_shader_compile")
      ? renderer.compileAsync(this.root, camera, scene)
      : renderer.compile(this.root, camera, scene);
    /* sent to the graphics card one by one, not all in the first frame */
    const uploads = [...this.textures, ...this.state.cards.map((_, i) => this.faces.texture(i))];
    await inChunks(
      uploads.map((made) => () => renderer.initTexture(made)),
      signal,
    );
    if ((signal as { aborted: boolean }).aborted) return false;
    if (compiled instanceof Promise) await compiled;
    /* without that extension each program is waited for on its own, so the page can respond between */
    else
      await inChunks(
        (renderer.info.programs ?? []).map((program) => () => void program.getUniforms()),
        signal,
      );
    this.compiling = false;
    /* aborted while the shaders were compiling */
    if ((signal as { aborted: boolean }).aborted) return false;
    scene.add(this.root);
    this.context.invalidate();
    void document.fonts?.load("700 40px 'Chakra Petch'").then((fonts) => {
      if (fonts.length && !signal.aborted) this.faces.redraw();
    });
    return true;
  }

  /** Scenery that takes long to paint. All of it fades in at once behind the board. */
  private async paintScenery() {
    const { signal } = this;
    if (!signal || this.painted.scenery !== "no") return;
    this.painted.scenery = "started";
    const detail = DETAIL[this.context.quality];
    const late: MeshBasicMaterial[] = [];
    const hide = (material: MeshBasicMaterial) => {
      material.opacity = 0;
      late.push(material);
    };
    const show = (kind: CutoutKind, source: HTMLCanvasElement) =>
      hide(this.cutouts.add(kind, this.upload(source)));
    await inChunks(
      [
        ...SKY_SHEETS.slice(1).map((sheet, i) => () =>
          paintSheet(sheet, Math.round(detail.sky * sheet.detail), (source) =>
            hide(this.addSky(this.upload(source), i + 1)),
          ),
        ),
        () => show("pineA", paintPine(4, detail.trees)),
        () => show("pineB", paintPine(11, detail.trees)),
        () => show("shrub", paintShrub()),
        () => show("red", paintFrame(STREAMERS.red, 0, detail.drawings)),
        () => show("ochre", paintFrame(STREAMERS.ochre, 0, detail.drawings)),
      ],
      signal,
    );
    if (signal.aborted) return;
    this.painted.scenery = "yes";
    this.fadeIn(late);
    void this.paintMotion();
  }

  /** All other frames of the moving drawings. With reduced motion they are never needed. */
  private async paintMotion() {
    const { signal } = this;
    if (
      !signal ||
      this.state.reducedMotion ||
      this.painted.scenery !== "yes" ||
      this.painted.motion !== "no"
    )
      return;
    this.painted.motion = "started";
    const scale = DETAIL[this.context.quality].drawings;
    const rest = (kind: CutoutKind, drawing: Drawing) =>
      Array.from({ length: drawing.frames - 1 }, (_, i) => () => {
        this.cutouts.add(kind, this.upload(paintFrame(drawing, i + 1, scale)));
      });
    await inChunks(
      [
        ...ELEMENT_KINDS.flatMap((kind) => rest(kind, BOWL_DRAWINGS[kind])),
        ...rest("red", STREAMERS.red),
        ...rest("ochre", STREAMERS.ochre),
        ...ELEMENT_KINDS.flatMap((kind) => {
          const frames: Texture[] = [];
          return Array.from({ length: LANDING_FRAMES }, (_, frame) => () => {
            frames.push(this.upload(paintFrame(LANDINGS[kind], frame, scale)));
            if (frames.length === LANDING_FRAMES) this.landings.set(kind, frames);
          });
        }),
      ],
      signal,
      { gentle: true },
    );
    if (signal.aborted) return;
    this.painted.motion = "yes";
    this.syncAmbient();
  }

  /** The page can be seen. Hidden pages have no ambient motion. */
  setVisible(visible: boolean) {
    this.isVisible = visible;
    this.syncAmbient();
    if (visible) this.context.invalidate();
  }

  private syncAmbient() {
    const { reducedMotion } = this.state;
    this.ambient.setActive(this.painted.motion === "yes" && this.isVisible && !reducedMotion);
  }

  /**
   * A device that cannot keep up gets still drawings. This is decided right after the scene has
   * started, or between two screens, but never later during a game.
   */
  private easeOff() {
    if (!this.ambient.isSlow() || (this.state.view === "game" && !this.ambient.isNew())) return;
    this.painted.motion = "started";
    this.syncAmbient();
  }

  /** Only surfaces seen at an angle need extra samples. Sky, paper and cutouts face the camera. */
  private texture(source: HTMLCanvasElement, { repeat = false, slanted = false } = {}): CanvasTexture {
    const { renderer, quality } = this.context;
    const most = renderer.capabilities.getMaxAnisotropy();
    const samples = quality === "high" ? 4 : 2;
    const made = toTexture(source, slanted ? Math.min(samples, most) : 1, repeat);
    this.textures.push(made);
    return made;
  }

  /** Sent to the graphics card right away, not in the frame that needs it. */
  private upload(source: HTMLCanvasElement): CanvasTexture {
    const made = this.texture(source);
    this.context.renderer.initTexture(made);
    return made;
  }

  private addSky(map: Texture, index: number): MeshBasicMaterial {
    const material = new MeshBasicMaterial(
      index ? { map, transparent: true, depthWrite: false } : { map },
    );
    this.materials.push(material);
    const mesh = new Mesh(new PlaneGeometry(1, 1), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = index;
    this.skyGroup.add(mesh);
    const { depth = 0 } = SKY_SHEETS[index] ?? {};
    this.sky.push({ mesh, depth, behind: SKY_BEHIND - index * SKY_STEP });
    this.layoutSky();
    return material;
  }

  private fadeIn(materials: readonly MeshBasicMaterial[]) {
    const now = performance.now();
    for (const material of materials) this.fades.set(material, now);
    this.context.invalidate();
  }

  private moveFades(now: number): boolean {
    for (const [material, start] of this.fades) {
      const u = this.state.reducedMotion ? 1 : Math.max(0, now - start) / FADE_MS;
      material.opacity = u >= 1 ? 1 : smooth(u);
      if (u >= 1) this.fades.delete(material);
    }
    return this.fades.size > 0;
  }

  setState(state: StageState) {
    if (this.compiling) return;
    const before = this.state;
    this.state = state;
    if (!this.built) return;
    const now = performance.now();
    if (state.layout !== before.layout) this.buildBoards();
    else this.syncCards(now, !state.reducedMotion);
    state.cards.forEach((card, i) => this.faces.set(i, card));
    if (
      state.layout !== before.layout ||
      state.view !== before.view ||
      state.insets !== before.insets
    )
      this.placeCamera(state.view !== before.view && state.layout === before.layout);
    if (state.reducedMotion) this.sway = { x: 0, y: 0, toX: 0, toY: 0 };
    void this.paintMotion();
    this.syncAmbient();
    this.player.setTurn(state.turn === "player");
    this.rival.setTurn(state.turn === "rival");
    this.refresh(now);
    this.context.invalidate();
  }

  resize(width: number, height: number) {
    if (this.compiling) return;
    if (!width || !height || (width === this.size.width && height === this.size.height)) return;
    this.size = { width, height };
    if (this.built) {
      this.placeCamera(false);
      this.context.invalidate();
    }
  }

  /** Pointer position inside the scene, in pixels, or null when it leaves. */
  setPointer(point: { x: number; y: number } | null) {
    this.pointer = point
      ? new Vector2((point.x / this.size.width) * 2 - 1, 1 - (point.y / this.size.height) * 2)
      : null;
    if (!this.built) return;
    if (!this.state.reducedMotion) {
      this.sway.toX = this.pointer?.x ?? 0;
      this.sway.toY = this.pointer?.y ?? 0;
      this.context.invalidate();
    }
    this.refresh(performance.now());
  }

  setFocus(position: number | null) {
    this.focused = position;
    if (this.built) this.refresh(performance.now());
  }

  /** Card that a click at this point would use. */
  cardAt(point: { x: number; y: number }): number | null {
    if (!this.built) return null;
    const { width, height } = this.size;
    return this.pick(new Vector2((point.x / width) * 2 - 1, 1 - (point.y / height) * 2));
  }

  /** Clickable card under the pointer. */
  get active(): number | null {
    return this.hovered;
  }

  /** Advances everything that moves. Returns whether another frame is needed. */
  update(now: number): boolean {
    if (!this.built) return false;
    let moving = this.moveCamera(now);
    let cardsChanged = false;
    for (const board of [this.player, this.rival]) {
      const result = board.update(now);
      moving ||= result.moving;
      cardsChanged ||= result.changed;
      for (const position of result.landed) this.land(board, position, now);
    }
    if (cardsChanged) this.context.renderer.shadowMap.needsUpdate = true;
    const effects = this.moveSprites(now);
    const sky = this.moveSky();
    const fading = this.moveFades(now);
    this.ambient.drawn();
    this.easeOff();
    if (this.painted.scenery === "no" && this.root.parent)
      /* after this frame, which is the first one with the board */
      setTimeout(() => void this.paintScenery());
    return moving || effects || sky || fading;
  }

  /** After the browser has restored a lost context. */
  restore() {
    this.context.renderer.shadowMap.needsUpdate = true;
    this.context.invalidate();
  }

  dispose() {
    this.ambient.setActive(false);
    this.cutouts.dispose();
    this.fades.clear();
    this.faces.dispose();
    if (this.built) {
      this.player.dispose();
      this.rival.dispose();
    }
    if (this.furniture) disposeGeometry(this.furniture);
    if (this.terrace) disposeGeometry(this.terrace);
    if (this.shapes) {
      this.shapes.player.dispose();
      this.shapes.rival.dispose();
    }
    this.paper?.geometry.dispose();
    for (const { mesh } of [...this.sprites, ...this.sky]) mesh.geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    this.sun.dispose();
    this.root.removeFromParent();
    this.built = false;
  }

  private buildBoards() {
    const { layout, turn } = this.state;
    if (this.furniture) {
      disposeGeometry(this.furniture);
      this.player.dispose();
      this.rival.dispose();
    }
    const place = placements(layout);
    const grid = gridFor(layout);
    const materials = this.boardMaterials;
    this.furniture = buildFurniture(materials.paints, materials.atlas, layout);
    this.player = new Board({
      grid,
      riser: riserFor(layout),
      lean: PLAYER_LEAN,
      scale: 1,
      turned: false,
      placement: place.player,
      wood: PLAYER_WOOD,
      quadrant: (position) => quadrantOf(position, grid),
      faces: this.faces,
      materials,
      shapes: this.shapes.player,
    });
    this.rival = new Board({
      grid: RIVAL_GRID,
      riser: 0,
      lean: RIVAL_LEAN,
      scale: RIVAL_SCALE,
      turned: true,
      placement: place.rival,
      wood: RIVAL_WOOD,
      quadrant: (position) => rivalQuadrantOf(position),
      faces: null,
      materials,
      shapes: this.shapes.rival,
    });
    this.root.add(this.furniture, this.player.group, this.rival.group);
    this.cutouts.place(layout);
    this.player.setTurn(turn === "player");
    this.rival.setTurn(turn === "rival");
    this.syncCards(performance.now(), false);
    this.refresh(performance.now());
    this.context.renderer.shadowMap.needsUpdate = true;
  }

  private syncCards(now: number, animate: boolean) {
    const { cards, rivalCards } = this.state;
    cards.forEach((card, i) => this.player.setDown(i, card.down, now, animate));
    let turn = 0;
    rivalCards.forEach((card, i) => {
      if (this.rival.hitCards[i]?.down === card.down) return;
      this.rival.setDown(i, card.down, now, animate, RIVAL_STAGGER_MS * turn++);
    });
  }

  /** Looks up the card under the pointer again. Needed whenever a card or the camera changes. */
  private refresh(now: number) {
    const { cards, clickable, highlighted, reducedMotion } = this.state;
    const under = this.pointer && !this.travel ? this.pick(this.pointer) : null;
    this.hovered = under !== null && clickable.has(under) ? under : null;
    const large = enlargedCard({
      hovered: this.hovered,
      focused: this.focused,
      clickable,
      isDown: (position) => cards[position]?.down ?? false,
    });
    this.player.setEnlarged(large, now, !reducedMotion);
    this.player.setFrames(highlighted, this.focused);
    this.context.invalidate();
  }

  private pick(point: Vector2) {
    this.raycaster.setFromCamera(point, this.context.camera);
    return cardAt(this.raycaster.ray, this.player.hitCards);
  }

  private placeCamera(animate: boolean) {
    const { view, layout, insets } = this.state;
    const to = viewPose({ view, layout, insets, ...this.size });
    if (animate && this.pose && !this.state.reducedMotion) {
      this.travel = { from: this.pose, to, start: performance.now() };
      return;
    }
    this.travel = null;
    this.applyPose(to);
    this.refresh(performance.now());
  }

  private moveCamera(now: number): boolean {
    const { travel } = this;
    if (!travel) return false;
    const u = Math.min(1, (now - travel.start) / CAMERA_MS);
    if (u >= 1) {
      this.travel = null;
      this.applyPose(travel.to);
      this.refresh(now);
      return false;
    }
    const e = smooth(Math.max(0, u));
    const { from, to } = travel;
    const position = from.position.clone().lerp(to.position, e);
    /* the camera flies a low arc */
    position.y += Math.sin(e * Math.PI) * 1.2;
    this.applyPose({
      position,
      target: from.target.clone().lerp(to.target, e),
      sky: {
        x: from.sky.x + (to.sky.x - from.sky.x) * e,
        y: from.sky.y + (to.sky.y - from.sky.y) * e,
      },
    });
    return true;
  }

  private applyPose(pose: ViewPose) {
    const { camera } = this.context;
    this.pose = pose;
    const distance = pose.position.distanceTo(pose.target);
    camera.fov = FOV;
    camera.aspect = this.size.width / this.size.height;
    camera.near = Math.max(2, distance - 18);
    camera.far = distance + SKY_FALLOFF;
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.player.setCamera(pose.position.clone().sub(pose.target).normalize());
    const { width, height } = this.size;
    this.boardMaterials.paints.setScreen(width, height, this.context.renderer.getPixelRatio());
    this.cutouts.face(camera);
    this.layoutSky();
  }

  /** The painted sheets hang behind the terrace, each at its own distance from the camera. */
  private layoutSky() {
    const { camera } = this.context;
    const pose = this.pose;
    if (!pose) return;
    const distance = pose.position.distanceTo(pose.target);
    this.skyGroup.position.copy(camera.position);
    this.skyGroup.quaternion.copy(camera.quaternion);
    const { width, height } = this.size;
    /* scene units for one pixel, at some distance from the camera */
    const unit = (z: number) => (2 * Math.tan((FOV * Math.PI) / 360) * z) / height;
    for (const { mesh, depth, behind } of this.sky) {
      const z = distance + behind;
      const { x, y, size } = skySheet(depth, pose.sky, this.sway, width, height);
      mesh.scale.setScalar(size * unit(z));
      mesh.position.set(x * unit(z), y * unit(z), -z);
    }
    /* the grain covers the finished picture, whatever its distance */
    this.paper?.scale.set(width * unit(distance), height * unit(distance), 1);
    this.paper?.position.set(0, 0, -distance);
    this.paper?.material.map?.repeat.set(width / PAPER_TILE, height / PAPER_TILE);
  }

  private moveSky(): boolean {
    const { sway } = this;
    const dx = sway.toX - sway.x;
    const dy = sway.toY - sway.y;
    if (Math.abs(dx) + Math.abs(dy) < 0.01) return false;
    sway.x += dx * 0.14;
    sway.y += dy * 0.14;
    this.layoutSky();
    return true;
  }

  private land(board: Board, position: number, now: number) {
    const sprite = this.sprites.find((s) => !s.mesh.visible) ?? this.sprites[0];
    if (!sprite) return;
    const own = board === this.player;
    const frames = this.landings.get(
      own ? quadrantOf(position, gridFor(this.state.layout)) : rivalQuadrantOf(position),
    );
    /* still being painted */
    if (!frames) return;
    sprite.frames = frames;
    sprite.start = now;
    sprite.mesh.visible = true;
    sprite.mesh.position.copy(board.landingPoint(position));
    sprite.mesh.scale.setScalar(own ? 1 : RIVAL_LANDING);
  }

  private moveSprites(now: number): boolean {
    let moving = false;
    for (const sprite of this.sprites) {
      if (!sprite.mesh.visible) continue;
      const u = (now - sprite.start) / EFFECT_MS;
      if (u >= 1) {
        sprite.mesh.visible = false;
        moving = true;
        continue;
      }
      moving = true;
      sprite.mesh.quaternion.copy(this.context.camera.quaternion);
      const step = Math.min(LANDING_FRAMES - 1, Math.floor(Math.max(0, u) * LANDING_FRAMES));
      sprite.mesh.material.map = sprite.frames[step] ?? null;
    }
    return moving;
  }
}
