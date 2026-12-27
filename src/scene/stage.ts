import {
  AmbientLight,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Vector2,
  Vector3,
  type CanvasTexture,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "three";
import { Board, createCardShapes, type BoardMaterials } from "./board";
import { CardFaces } from "./faces";
import type { CameraPose } from "./framing";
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
import { CAMERA_MS, EFFECT_MS, smooth } from "./motion";
import { MAT, PLAYER_WOOD, RIVAL_WOOD } from "./palette";
import { inChunks } from "./paint";
import { celRamp, createPaints, disposeGeometry } from "./solids";
import { ELEMENT_KINDS, type ElementKind } from "./symbols";
import { buildFurniture, buildTerrace, TERRACE } from "./terrace";
import {
  atlasCanvas,
  EFFECT_FRAMES,
  effectCanvas,
  effectUv,
  paintAtlas,
  paintBrushTile,
  paintClouds,
  paintEffect,
  paintFarRocks,
  paintFloor,
  paintSky,
  toTexture,
} from "./textures";
import type { BoardProps, Insets, SceneQuality } from "./types";
import { FOV, viewPose } from "./views";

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

interface Sprite {
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  kind: ElementKind;
  start: number;
  frame: number;
}

interface SkyLayer {
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  behind: number;
  /** How far the layer slides, as a share of the screen. */
  slide: number;
  grow: number;
  lift: number;
}

interface Travel {
  from: CameraPose;
  to: CameraPose;
  start: number;
}

/** The whole 3D scene, without React. It draws nothing by itself: it only asks for frames. */
export class Stage {
  private readonly root = new Group();
  private readonly textures: Texture[] = [];
  private readonly materials: { dispose: () => void }[] = [];
  private readonly faces: CardFaces;
  private readonly sprites: Sprite[] = [];
  private readonly sky: SkyLayer[] = [];
  private readonly skyGroup = new Group();
  /** Clouds in front of the stem. */
  private bank: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null;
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
  private pose: CameraPose | null = null;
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
    const shade = new Color("#ab9fb0");
    const light = new Color(1 - shade.r, 1 - shade.g, 1 - shade.b);
    this.sun = new DirectionalLight(light, Math.PI);
    this.sun.position.set(-15, 18, 8);
    this.sun.target.position.set(0, 0, TERRACE.z);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality === "high" ? 2048 : 1024);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.035;
    const shadow = this.sun.shadow.camera;
    shadow.left = shadow.bottom = -10.5;
    shadow.right = shadow.top = 10.5;
    shadow.near = 2;
    shadow.far = 46;
    this.root.add(new AmbientLight(shade, Math.PI), this.sun, this.sun.target);
  }

  /** Paints and builds everything in short chunks. Resolves to false when it was cancelled. */
  async build(signal: AbortSignal): Promise<boolean> {
    const { renderer, scene, camera, quality } = this.context;
    const high = quality === "high";
    const anisotropy = Math.min(high ? 8 : 2, renderer.capabilities.getMaxAnisotropy());
    const texture = (source: HTMLCanvasElement, repeat = false): CanvasTexture => {
      const made = toTexture(source, anisotropy, repeat);
      this.textures.push(made);
      return made;
    };
    const keep = <T extends { dispose: () => void }>(material: T): T => {
      this.materials.push(material);
      return material;
    };
    const ramp = celRamp();
    this.textures.push(ramp);
    const atlas = atlasCanvas();
    const effects = effectCanvas();
    const skySize = high ? 1024 : 512;
    const flat = (map: Texture) => keep(new MeshBasicMaterial({ map }));
    const clear = (map: Texture) =>
      keep(new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    const addSky = (
      material: MeshBasicMaterial,
      layer: Omit<SkyLayer, "mesh">,
    ) => {
      const mesh = new Mesh(new PlaneGeometry(1, 1), material);
      mesh.frustumCulled = false;
      mesh.renderOrder = this.sky.length;
      this.skyGroup.add(mesh);
      this.sky.push({ mesh, ...layer });
    };

    await inChunks(
      [
        () =>
          addSky(flat(texture(paintSky(skySize))), { behind: 32, slide: 0.006, grow: 1.08, lift: 0 }),
        () =>
          addSky(clear(texture(paintFarRocks(skySize))), {
            behind: 30.5,
            slide: 0.016,
            grow: 1.12,
            lift: 0.02,
          }),
        () =>
          addSky(
            clear(
              texture(
                paintClouds(skySize, skySize, 8, [
                  { y: 640, size: 44, count: 6 },
                  { y: 730, size: 60, count: 5 },
                  { y: 850, size: 84, count: 4 },
                  { y: 985, size: 110, count: 4 },
                ]),
              ),
            ),
            { behind: 29, slide: 0.03, grow: 1.16, lift: 0 },
          ),
        () => {
          const map = texture(
            paintClouds(skySize, skySize / 2, 14, [
              { y: 90, size: 40, count: 8 },
              { y: 165, size: 58, count: 7 },
              { y: 250, size: 74, count: 6 },
              { y: 345, size: 84, count: 6 },
              { y: 450, size: 90, count: 6 },
            ]),
          );
          this.bank = new Mesh(new PlaneGeometry(40, 20), clear(map));
          this.bank.renderOrder = 5;
          this.root.add(this.bank);
        },
        ...ELEMENT_KINDS.flatMap((kind) => [
          () => paintAtlas(atlas, kind),
          () => paintEffect(effects, kind),
        ]),
        () => {
          const paints = createPaints(texture(paintBrushTile(), true), ramp);
          this.materials.push(paints);
          const atlasMap = texture(atlas);
          this.boardMaterials = {
            paints,
            atlas: keep(new MeshToonMaterial({ map: atlasMap, gradientMap: ramp })),
            backs: flat(atlasMap),
            card: keep(new MeshToonMaterial({ gradientMap: ramp })),
            blankFace: keep(new MeshBasicMaterial({ color: MAT })),
          };
        },
        () => {
          const floor = keep(
            new MeshToonMaterial({
              map: texture(paintFloor(1024)),
              gradientMap: ramp,
              polygonOffset: true,
              polygonOffsetFactor: 1,
              polygonOffsetUnits: 2,
            }),
          );
          this.terrace = buildTerrace(this.boardMaterials.paints, floor);
          this.root.add(this.terrace);
        },
        () => {
          this.shapes = { player: createCardShapes(true), rival: createCardShapes(false) };
          const material = clear(texture(effects));
          material.depthTest = false;
          for (let i = 0; i < 12; i++) {
            const mesh = new Mesh(new PlaneGeometry(1, 1), material);
            mesh.geometry.translate(0, 0.24, 0);
            mesh.visible = false;
            mesh.renderOrder = 20;
            this.root.add(mesh);
            this.sprites.push({ mesh, kind: "water", start: 0, frame: -1 });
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
    return moving || effects || sky;
  }

  /** After the browser has restored a lost context. */
  restore() {
    this.context.renderer.shadowMap.needsUpdate = true;
    this.context.invalidate();
  }

  dispose() {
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
    this.bank?.geometry.dispose();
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
    this.applyPose({
      position: travel.from.position.clone().lerp(travel.to.position, e),
      target: travel.from.target.clone().lerp(travel.to.target, e),
    });
    return true;
  }

  private applyPose(pose: CameraPose) {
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
    /* its top edge meets the stem, and it hangs between the stem and the camera */
    this.bank?.quaternion.copy(camera.quaternion);
    this.bank?.position
      .set(0, -7.8, TERRACE.z)
      .addScaledVector(pose.position.clone().sub(pose.target).normalize(), 7)
      .addScaledVector(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion), -9);
    /* the side of the view decides which part of the sky shows */
    const yaw = Math.atan2(camera.position.x - pose.target.x, camera.position.z - pose.target.z);
    for (const { mesh, behind, slide, grow, lift } of this.sky) {
      const z = distance + behind;
      const screen = 2 * Math.tan((FOV * Math.PI) / 360) * z;
      const cover = screen * Math.max(1, camera.aspect) * grow;
      mesh.scale.set(cover, cover, 1);
      mesh.position.set(
        (yaw * 0.9 - this.sway.x) * slide * screen,
        (lift - this.sway.y * slide * 0.5) * screen,
        -z,
      );
    }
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
    sprite.kind = own
      ? quadrantOf(position, gridFor(this.state.layout))
      : rivalQuadrantOf(position);
    sprite.start = now;
    sprite.frame = -1;
    sprite.mesh.visible = true;
    sprite.mesh.position.copy(board.landingPoint(position));
    sprite.mesh.scale.setScalar(own ? 2.3 : 1.7);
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
      const step = Math.min(EFFECT_FRAMES - 1, Math.floor(u * EFFECT_FRAMES));
      if (step === sprite.frame) continue;
      sprite.frame = step;
      const { left, right, top, bottom } = effectUv(sprite.kind, step);
      const uv = sprite.mesh.geometry.getAttribute("uv");
      uv.setXY(0, left, top);
      uv.setXY(1, right, top);
      uv.setXY(2, left, bottom);
      uv.setXY(3, right, bottom);
      uv.needsUpdate = true;
    }
    return moving;
  }
}
