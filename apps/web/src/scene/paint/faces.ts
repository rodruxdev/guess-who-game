import { CanvasTexture, SRGBColorSpace } from "three";
import { coverCrop, fitName } from "./faceLayout";
import { createLoadQueue, loadPicture } from "./loadQueue";
import { INK, MAT, MAT_GROUND } from "./palette";
import { canvas, dryStroke, outline, penOf, type Pen } from "./paint";
import type { PlayerCard } from "../types";

/** Inner size of the card face, in canvas pixels. It matches the shape of the 3D face. */
export const FACE = { width: 264, height: 348 };
const WINDOW = { x: 13, y: 13, width: 238, height: 214 };
/** High enough for a long name on two large lines. */
export const NAME_BOX = { x: 6, y: 230, width: 252, height: 112 };
export const NAME_LINES = { maxSize: 60, maxLines: 2, leading: 0.98 };
const FONT = "'Chakra Petch', 'Segoe UI', system-ui, sans-serif";

function writeName(
  pen: Pen,
  name: string,
  box: { x: number; y: number; width: number; height: number },
  options: { maxSize: number; maxLines: number; leading: number },
) {
  pen.font = `700 100px ${FONT}`;
  const { lines, size } = fitName(name, {
    ...box,
    ...options,
    measure: (text) => pen.measureText(text).width / 100,
  });
  pen.font = `700 ${size}px ${FONT}`;
  pen.fillStyle = "#2c211d";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  const step = size * options.leading;
  lines.forEach((line, i) => {
    pen.fillText(
      line,
      box.x + box.width / 2,
      box.y + box.height / 2 + (i - (lines.length - 1) / 2) * step + size * 0.04,
      box.width,
    );
  });
}

export function drawFace(pen: Pen, name: string, picture: HTMLImageElement | null) {
  pen.fillStyle = MAT;
  pen.fillRect(0, 0, FACE.width, FACE.height);
  if (!picture) {
    /* the whole card becomes a name card */
    pen.fillStyle = MAT_GROUND;
    const shape = () => {
      pen.beginPath();
      pen.roundRect(WINDOW.x, WINDOW.y, WINDOW.width, FACE.height - WINDOW.y * 2, 8);
    };
    shape();
    pen.fill();
    for (let i = 0; i < 5; i++) {
      const y = 50 + i * 62;
      dryStroke(pen, [26, y], [236, y - 8], 34, "#fff6e0", 0.3, 9 + i, 4);
    }
    // The strokes above have left their own path.
    shape();
    outline(pen, 3.5, INK, 0.8);
    pen.fillStyle = INK;
    for (const y of [52, FACE.height - 56]) pen.fillRect(FACE.width / 2 - 32, y, 64, 4);
    writeName(
      pen,
      name,
      { x: 18, y: 66, width: FACE.width - 36, height: FACE.height - 132 },
      { ...NAME_LINES, maxLines: 4 },
    );
    return;
  }
  const crop = coverCrop({ width: picture.naturalWidth, height: picture.naturalHeight }, WINDOW);
  pen.fillStyle = MAT_GROUND;
  pen.fillRect(WINDOW.x, WINDOW.y, WINDOW.width, WINDOW.height);
  pen.imageSmoothingQuality = "high";
  pen.drawImage(
    picture,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    WINDOW.x,
    WINDOW.y,
    WINDOW.width,
    WINDOW.height,
  );
  pen.beginPath();
  pen.rect(WINDOW.x, WINDOW.y, WINDOW.width, WINDOW.height);
  outline(pen, 3.5);
  writeName(pen, name, NAME_BOX, NAME_LINES);
}

interface Face {
  name: string;
  url: string | null;
  picture: HTMLImageElement | null;
  texture: CanvasTexture;
  source: HTMLCanvasElement;
  load: AbortController | null;
}

const PARALLEL_LOADS = 4;
const LOAD_TIMEOUT_MS = 15_000;

/** One texture for each position. Pictures are loaded a few at a time and dropped on change. */
export class CardFaces {
  private faces: Face[] = [];
  private readonly queue = createLoadQueue({
    limit: PARALLEL_LOADS,
    timeoutMs: LOAD_TIMEOUT_MS,
    load: loadPicture,
  });

  constructor(
    private readonly anisotropy: number,
    private readonly onChange: () => void,
  ) {}

  texture(position: number): CanvasTexture {
    return this.face(position).texture;
  }

  set(position: number, { name, pictureUrl }: Pick<PlayerCard, "name" | "pictureUrl">) {
    const face = this.face(position);
    if (face.name === name && face.url === pictureUrl) return;
    face.name = name;
    if (face.url !== pictureUrl) {
      face.load?.abort();
      face.load = null;
      face.picture = null;
      face.url = pictureUrl;
      if (pictureUrl) this.load(face, pictureUrl);
    }
    this.draw(face);
  }

  /** Writes the names again, once the web font is there. */
  redraw() {
    for (const face of this.faces) this.draw(face);
  }

  dispose() {
    for (const face of this.faces) {
      face.load?.abort();
      face.picture = null;
      face.texture.dispose();
      face.source.width = face.source.height = 0;
    }
    this.faces = [];
  }

  private face(position: number): Face {
    let face = this.faces[position];
    if (!face) {
      const source = canvas(FACE.width, FACE.height, () => undefined);
      const texture = new CanvasTexture(source);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = this.anisotropy;
      face = { name: "", url: null, picture: null, texture, source, load: null };
      this.faces[position] = face;
    }
    return face;
  }

  private load(face: Face, url: string) {
    const load = new AbortController();
    face.load = load;
    this.queue.add(url, load.signal).then(
      (picture) => {
        if (load.signal.aborted) return;
        face.load = null;
        face.picture = picture;
        this.draw(face);
      },
      () => {
        /* the name card is already there */
        if (face.load === load) face.load = null;
      },
    );
  }

  private draw(face: Face) {
    const pen = penOf(face.source);
    if (!pen) return;
    drawFace(pen, face.name, face.picture);
    face.texture.needsUpdate = true;
    this.onChange();
  }
}
