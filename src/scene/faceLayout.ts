export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Part of a picture that fills the window. Tall pictures keep more of the top, where faces are. */
export function coverCrop(
  source: { width: number; height: number },
  window: { width: number; height: number },
  focusY = 0.15,
): Rect {
  const scale = Math.max(window.width / source.width, window.height / source.height);
  const width = window.width / scale;
  const height = window.height / scale;
  return {
    x: (source.width - width) / 2,
    y: (source.height - height) * focusY,
    width,
    height,
  };
}

function* splits(words: string[], lines: number): Generator<string[]> {
  if (lines === 1) {
    yield [words.join(" ")];
    return;
  }
  for (let i = 1; i <= words.length - lines + 1; i++)
    for (const rest of splits(words.slice(i), lines - 1))
      yield [words.slice(0, i).join(" "), ...rest];
}

interface FitOptions {
  width: number;
  height: number;
  maxSize: number;
  maxLines: number;
  /** Line height as a multiple of the text size. */
  leading: number;
  /** Width of a text at size 1. */
  measure: (text: string) => number;
}

/** The line breaks that let a name be written as large as possible. */
export function fitName(name: string, options: FitOptions): { lines: string[]; size: number } {
  const words = name.trim().split(/\s+/);
  let best = { lines: [name.trim()], size: 0 };
  for (let count = 1; count <= Math.min(options.maxLines, words.length); count++)
    for (const lines of splits(words, count)) {
      const widest = Math.max(...lines.map(options.measure), 1e-6);
      const size = Math.min(
        options.maxSize,
        options.width / widest,
        options.height / (count * options.leading),
      );
      if (size > best.size * 1.02) best = { lines, size };
    }
  return best;
}
