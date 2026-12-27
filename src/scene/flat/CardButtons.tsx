import { useRef, useState, type ReactNode } from "react";
import { moveFocus } from "../engine/interaction";
import type { BoardProps, PlayerCard } from "../types";

type Props = Pick<BoardProps, "cards" | "clickable" | "onToggleCard" | "strings"> & {
  className: string;
  buttonClassName: string;
  cols: number;
  highlighted?: number | null;
  children: (card: PlayerCard, position: number) => ReactNode;
  /** Card with visible keyboard focus. */
  onFocusCard?: (position: number | null) => void;
};

function focusIsVisible(element: Element) {
  try {
    return element.matches(":focus-visible");
  } catch {
    return true;
  }
}

/** A real button for every card. One Tab stop; the arrow keys, Home and End move between cards. */
export function CardButtons({
  cards,
  clickable,
  onToggleCard,
  strings,
  className,
  buttonClassName,
  cols,
  highlighted = null,
  children,
  onFocusCard,
}: Props) {
  const [stop, setStop] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="group" aria-label={strings.playerBoard} className={className}>
      {cards.map((card, position) => {
        const active = clickable.has(position);
        return (
          <button
            key={position}
            ref={(element) => {
              buttons.current[position] = element;
            }}
            type="button"
            className={buttonClassName}
            aria-label={strings.cardLabel(card.name, card.down)}
            /* still reachable, so its name and state can be read */
            aria-disabled={!active}
            aria-current={position === highlighted ? "true" : undefined}
            data-down={card.down}
            tabIndex={position === Math.min(stop, cards.length - 1) ? 0 : -1}
            onClick={() => {
              if (active) onToggleCard(position);
            }}
            onFocus={(event) => {
              setStop(position);
              if (focusIsVisible(event.currentTarget)) onFocusCard?.(position);
            }}
            onBlur={() => onFocusCard?.(null)}
            onKeyDown={(event) => {
              const next = moveFocus(position, event.key, cols, cards.length);
              if (next === null) return;
              event.preventDefault();
              buttons.current[next]?.focus();
            }}
          >
            {children(card, position)}
          </button>
        );
      })}
    </div>
  );
}
