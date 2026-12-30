import { useEffect, useMemo, useRef, useState } from "react";
import { FALL_MS } from "./engine/motion";
import type { PlayerCard } from "./types";

const samePeople = (some: readonly PlayerCard[], others: readonly PlayerCard[]) =>
  some.length === others.length && some.every(({ id }, position) => id === others[position]?.id);

/**
 * The cards to show. When other people come, such as in a new game, all the cards fall first. They change while
 * they lie down, where nobody sees it, and then the new ones rise. Without motion they only change.
 */
export function useDealtCards(cards: readonly PlayerCard[], reducedMotion: boolean) {
  /** The last ones of the people who are on the board. */
  const [shown, setShown] = useState(cards);
  const isDealing = !reducedMotion && !samePeople(shown, cards);
  if (!isDealing && shown !== cards) setShown(cards);

  const latest = useRef(cards);
  useEffect(() => {
    latest.current = cards;
  });
  useEffect(() => {
    if (!isDealing) return;
    const timer = setTimeout(() => setShown(latest.current), FALL_MS);
    return () => clearTimeout(timer);
  }, [isDealing]);

  const fallen = useMemo(() => shown.map((card) => ({ ...card, down: true })), [shown]);
  return { cards: isDealing ? fallen : cards, isDealing };
}
