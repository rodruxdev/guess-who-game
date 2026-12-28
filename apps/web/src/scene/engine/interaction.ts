export const MAX_ENLARGE = 1.16;

interface EnlargeInput {
  hovered: number | null;
  /** Card with keyboard focus. */
  focused: number | null;
  clickable: ReadonlySet<number>;
  isDown: (position: number) => boolean;
}

/** The one card shown larger. The pointer wins over the keyboard, and a lowered card never grows. */
export function enlargedCard({ hovered, focused, clickable, isDown }: EnlargeInput): number | null {
  for (const position of [hovered, focused])
    if (position !== null && clickable.has(position)) return isDown(position) ? null : position;
  return null;
}

/** Next card for an arrow key, or null when the key does nothing. It never wraps to another row. */
export function moveFocus(
  position: number,
  key: string,
  cols: number,
  count: number,
): number | null {
  const col = position % cols;
  switch (key) {
    case "ArrowLeft":
      return col > 0 ? position - 1 : null;
    case "ArrowRight":
      return col < cols - 1 && position + 1 < count ? position + 1 : null;
    case "ArrowUp":
      return position >= cols ? position - cols : null;
    case "ArrowDown":
      return position + cols < count ? position + cols : null;
    case "Home":
      return position === 0 ? null : 0;
    case "End":
      return position === count - 1 ? null : count - 1;
    default:
      return null;
  }
}
