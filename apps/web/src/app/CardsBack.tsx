import type { GameMessage } from "@whox-that/core/protocol";
import { useTranslation } from "react-i18next";

interface Props {
  game: GameMessage | null;
  positions: readonly number[];
}

/** Tells a screen reader which cards went back, because the server refused them. The others see it on the board. */
export function CardsBack({ game, positions }: Props) {
  const { t } = useTranslation();
  return (
    <p aria-live="polite" className="sr-only">
      {positions.map((position) => {
        const card = game?.view.own.cards[position];
        const name = game?.characters.find(({ id }) => id === card?.character)?.name;
        return <span key={position}>{t(card?.down ? "board.backDown" : "board.backUp", { name })} </span>;
      })}
    </p>
  );
}
