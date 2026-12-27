import { ELEMENT_KINDS, type ElementKind } from "./symbols";

/** See symbol-files/README.md. Only while developing: a build never includes these files. */
const files: Record<string, string> =
  import.meta.env.DEV && import.meta.env.MODE !== "test"
    ? (await import("./symbolFilesHere")).default
    : {};

export function symbolUrls(found: Record<string, string>): Partial<Record<ElementKind, string>> {
  const urls: Partial<Record<ElementKind, string>> = {};
  for (const [path, url] of Object.entries(found)) {
    const name = path.split("/").at(-1)?.split(".")[0];
    const kind = ELEMENT_KINDS.find((element) => element === name);
    if (kind) urls[kind] = url;
  }
  return urls;
}

export const SYMBOL_URLS = symbolUrls(files);

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const VISIBLE = 40;

/** The part of a picture that isn't transparent. Null if it is empty or has no background to remove. */
export function shapeBox(pixels: Uint8ClampedArray, width: number, height: number): Box | null {
  let [left, top, right, bottom, count] = [width, height, -1, -1, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((pixels[(y * width + x) * 4 + 3] ?? 0) <= VISIBLE) continue;
      count++;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (count === 0 || count === width * height) return null;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

const SIZE = 256;
const shapes: Partial<Record<ElementKind, HTMLCanvasElement>> = {};
const tinted = new Map<string, HTMLCanvasElement>();
let loading: Promise<void> | null = null;

/** Loads the files once. It never fails: an element without a usable file keeps its own symbol. */
export function loadSymbolFiles(): Promise<void> {
  loading ??= Promise.all(
    ELEMENT_KINDS.map(async (kind) => {
      const url = SYMBOL_URLS[kind];
      if (!url) return;
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const shape = cut(image);
        if (shape) shapes[kind] = shape;
      } catch {
        console.warn(`The symbol file for ${kind} can't be used.`);
      }
    }),
  ).then(() => undefined);
  return loading;
}

const blank = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  return canvas;
};

/** The shape alone, centered and as large as fits. */
function cut(image: HTMLImageElement): HTMLCanvasElement | null {
  const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
  const source = document.createElement("canvas");
  source.width = Math.max(1, Math.round(image.naturalWidth * scale));
  source.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const reader = source.getContext("2d", { willReadFrequently: true });
  const result = blank();
  const pen = result.getContext("2d");
  if (!reader || !pen) return null;
  reader.drawImage(image, 0, 0, source.width, source.height);
  const { data } = reader.getImageData(0, 0, source.width, source.height);
  const box = shapeBox(data, source.width, source.height);
  if (!box) return null;
  const fit = SIZE / Math.max(box.width, box.height);
  const [width, height] = [box.width * fit, box.height * fit];
  pen.imageSmoothingQuality = "high";
  pen.drawImage(source, box.x, box.y, box.width, box.height, (SIZE - width) / 2, (SIZE - height) / 2, width, height);
  return result;
}

/** The loaded shape in one flat color, or null to use the game's own symbol. */
export function symbolPicture(kind: ElementKind, color: string): HTMLCanvasElement | null {
  const shape = shapes[kind];
  if (!shape) return null;
  const key = `${kind} ${color}`;
  const known = tinted.get(key);
  if (known) return known;
  const picture = blank();
  const pen = picture.getContext("2d");
  if (!pen) return null;
  pen.drawImage(shape, 0, 0);
  pen.globalCompositeOperation = "source-in";
  pen.fillStyle = color;
  pen.fillRect(0, 0, SIZE, SIZE);
  tinted.set(key, picture);
  return picture;
}
