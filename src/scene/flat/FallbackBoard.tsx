import type { CSSProperties } from "react";
import { CardButtons } from "./CardButtons";
import { CardPicture } from "./CardPicture";
import { ElementSymbol } from "./ElementSymbol";
import { gridFor, quadrantOf, RIVAL_GRID, rivalQuadrantOf } from "../engine/layout";
import { PaintedSky } from "./PaintedSky";
import { ELEMENT_COLORS } from "../paint/palette";
import type { ElementKind } from "../symbols/symbols";
import type { BoardProps, Insets } from "../types";
import "../scene.css";

const colors = (kind: ElementKind) =>
  ({
    "--surface": ELEMENT_COLORS[kind].surface,
    "--slot": ELEMENT_COLORS[kind].slot,
  }) as CSSProperties;

/** The whole game board without WebGL, with the same cards, names and controls. */
export function FallbackBoard({
  cards,
  rivalCards,
  clickable,
  onToggleCard,
  highlighted,
  turn,
  view,
  layout,
  reducedMotion,
  strings,
  insets,
}: BoardProps & { insets?: Insets }) {
  const grid = gridFor(layout);
  const up = rivalCards.filter((card) => !card.down).length;
  return (
    <div
      className="gw-fallback"
      data-layout={layout}
      data-view={view}
      data-turn={turn ?? "none"}
      data-still={reducedMotion}
      style={
        insets && {
          padding: `${insets.top}px ${insets.right}px ${insets.bottom}px ${insets.left}px`,
        }
      }
    >
      <PaintedSky />
      <div className="gw-fallback__stage">
        <div className="gw-tray gw-tray--rival" role="img" aria-label={strings.rivalBoard(up, rivalCards.length)}>
          {/* seen from behind: the rival's last card is the first one here */}
          {rivalCards.map((_, seen) => {
            const position = RIVAL_GRID.cols * RIVAL_GRID.rows - 1 - seen;
            const kind = rivalQuadrantOf(position);
            return (
              <span
                key={position}
                className="gw-back"
                data-down={rivalCards[position]?.down ?? false}
                style={colors(kind)}
              >
                <span className="gw-back__flap">
                  <ElementSymbol kind={kind} />
                </span>
              </span>
            );
          })}
        </div>
        <CardButtons
          cards={cards}
          clickable={clickable}
          onToggleCard={onToggleCard}
          strings={strings}
          highlighted={highlighted}
          cols={grid.cols}
          className="gw-tray gw-tray--player"
          buttonClassName="gw-card"
        >
          {(card, position) => {
            const kind = quadrantOf(position, grid);
            return (
              <>
                <span className="gw-card__slot" style={colors(kind)}>
                  <ElementSymbol kind={kind} />
                  <span className="gw-card__gone">{card.name}</span>
                </span>
                <span className="gw-card__flap">
                  <CardPicture name={card.name} url={card.pictureUrl} />
                  <span className="gw-card__name">{card.name}</span>
                </span>
              </>
            );
          }}
        </CardButtons>
      </div>
    </div>
  );
}
