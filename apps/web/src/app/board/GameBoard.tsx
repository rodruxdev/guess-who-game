import { useMemo } from "react";
import type { Character } from "@whox-that/core/characters";
import { CHARACTER_COUNT, type GameView } from "@whox-that/core/game";
import { BoardScene, type BoardSceneProps, CARD_COUNT, pickLayout } from "../../scene";
import { useGameTexts } from "../friend";
import { useReducedMotion, useWindowSize } from "../hooks";

export interface GameBoardProps {
  /** Null on the home screen, where the board is only decoration. */
  view: GameView | null;
  characters: readonly Character[];
  picked: string | null;
  canPress: boolean;
  isSmall: boolean;
  onPressCard: (position: number) => void;
}

interface Props extends GameBoardProps {
  /** The board can be seen and used. */
  onReady: () => void;
}

/**
 * The scene doesn't know the rules, so it has its own count of cards, which depends
 * on its grids. If the two counts differ, this line doesn't pass the type check.
 */
const CARDS: typeof CARD_COUNT = CHARACTER_COUNT;

const EMPTY_CARDS = Array.from({ length: CARDS }, (_, position) => ({
  id: String(position),
  name: "",
  pictureUrl: null,
  down: false,
}));
const EMPTY_RIVAL = EMPTY_CARDS.map((_, position) => ({ down: [1, 9, 16].includes(position) }));
const ALL: ReadonlySet<number> = new Set(EMPTY_CARDS.keys());
const NONE: ReadonlySet<number> = new Set();

/** Turns the player's view into the props of the scene. Loaded apart from the first screen. */
export default function GameBoard({ view, characters, picked, canPress, isSmall, onPressCard, onReady }: Props) {
  const t = useGameTexts();
  const reducedMotion = useReducedMotion();
  const { width, height } = useWindowSize();

  const cards = useMemo(() => {
    if (!view) {
      return characters.length === CARDS
        ? characters.map(({ id, name, pictureUrl }) => ({ id, name, pictureUrl, down: false }))
        : EMPTY_CARDS;
    }
    const byId = new Map(characters.map((character) => [character.id, character]));
    return view.own.cards.map(({ character: id, down }) => {
      const character = byId.get(id);
      return { id, down, name: character?.name ?? "", pictureUrl: character?.pictureUrl ?? null };
    });
  }, [view, characters]);
  const rivalCards = useMemo(
    () => (view ? view.other.down.map((down) => ({ down })) : EMPTY_RIVAL),
    [view],
  );
  const strings = useMemo<BoardSceneProps["strings"]>(
    () => ({
      playerBoard: t("board.yours"),
      cardLabel: (name, down) => t(down ? "board.cardDown" : "board.cardUp", { name }),
      rivalBoard: (up, total) => t("board.rival", { up, total }),
      up: t("board.up"),
      down: t("board.down"),
    }),
    [t],
  );
  const highlighted = cards.findIndex(({ id }) => id === picked);

  return (
    <BoardScene
      cards={cards}
      rivalCards={rivalCards}
      clickable={view && view.phase !== "ended" && canPress ? ALL : NONE}
      onToggleCard={onPressCard}
      highlighted={highlighted === -1 ? null : highlighted}
      // Before the start, on a call and after the end, the game waits for nobody.
      turn={view?.toAct ? view.turn : null}
      view={!view ? "home" : view.phase === "choosing" ? "choose" : "game"}
      layout={isSmall ? pickLayout(width, height) : "desktop"}
      reducedMotion={reducedMotion}
      strings={strings}
      onReady={onReady}
    />
  );
}
