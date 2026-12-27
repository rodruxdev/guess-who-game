import { CardButtons } from "./CardButtons";
import { CardPicture } from "./CardPicture";
import type { BoardProps } from "../types";
import "../scene.css";

type Props = Pick<BoardProps, "cards" | "clickable" | "onToggleCard" | "strings"> & {
  highlighted?: number | null;
  /** Hides the list from sight and keeps it for the keyboard and screen readers. */
  visuallyHidden?: boolean;
  /** Columns the arrow keys follow. Give the board's columns when the list is hidden. */
  cols?: number;
  onFocusCard?: (position: number | null) => void;
};

/** The player's cards as plain buttons, for a list view or beside the 3D board. */
export function CardList({ visuallyHidden = false, cols = 1, ...props }: Props) {
  return (
    <CardButtons
      {...props}
      cols={cols}
      className={visuallyHidden ? "gw-hidden" : "gw-list"}
      buttonClassName="gw-list__card"
    >
      {(card) =>
        visuallyHidden ? null : (
          <>
            <CardPicture name={card.name} url={card.pictureUrl} />
            <span className="gw-list__name">{card.name}</span>
            <span className="gw-list__state">
              {card.down ? props.strings.down : props.strings.up}
            </span>
          </>
        )
      }
    </CardButtons>
  );
}
