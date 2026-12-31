import { useEffect, useState } from "react";
import { messageText } from "./chat/messageText";
import { useGameTexts, useLanguage } from "./friend";

/** A person often moves several cards in a row, which are told together. */
const TOGETHER_MS = 1_500;

/** Tells a screen reader which cards the friend has moved. The others see it on the board. */
export function MovedCards({ down }: { down: readonly boolean[] }) {
  const t = useGameTexts();
  const language = useLanguage();
  const [told, setTold] = useState(down);
  const [text, setText] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      const moved = down.filter((isDown, position) => isDown !== told[position]);
      if (moved.length === 0) return;
      const lowered = moved.filter(Boolean).length;
      const params = {
        lowered,
        raised: moved.length - lowered,
        upCount: down.filter((isDown) => !isDown).length,
      };
      setText(messageText(t, language, { id: "moved", role: "system", key: "event.rivalMovedCards", params }));
      setTold(down);
    }, TOGETHER_MS);
    return () => clearTimeout(timer);
  }, [down, told, t, language]);
  return (
    <p aria-live="polite" className="sr-only">
      {text}
    </p>
  );
}
