import type { TFunction } from "i18next";
import { useState } from "react";
import type { GameView } from "@whox-that/core/game";
import { useGameTexts } from "./friend";
import { clockText, useSecondsLeft } from "./timeLeft";

/** From here the countdown stands out. */
const LAST_SECONDS = 15;

interface Props {
  view: GameView;
  className?: string;
}

/** How long the step still has, next to the turn. A screen reader finds it, but SpokenClock is what it hears. */
export function StepClock({ view: { deadline, turn }, className = "" }: Props) {
  const t = useGameTexts();
  const seconds = useSecondsLeft(deadline);
  if (seconds === null) return null;
  const time = clockText(seconds);
  const isLast = seconds <= LAST_SECONDS;
  const look = !isLast ? "" : `font-semibold ${turn === "player" ? "bg-paper text-ink" : "bg-ink text-white"}`;
  return (
    <p className={`rounded-[5px] px-1.5 text-[15px] leading-6 whitespace-nowrap tabular-nums ${look} ${className}`}>
      {seconds === 0 ? time : t(isLast ? "clock.last" : "clock.left", { time })}
    </p>
  );
}

/** Tells a screen reader how long the person has, when their step starts and once near its end. */
export const SpokenClock = ({ view: { deadline, toAct } }: Pick<Props, "view">) => (
  <p aria-live="polite" className="sr-only">
    {/* Each step has another deadline. */}
    {deadline !== null && toAct === "player" && <TimeOfStep key={deadline} until={deadline} />}
  </p>
);

function TimeOfStep({ until }: { until: number }) {
  const t = useGameTexts();
  const seconds = useSecondsLeft(until) ?? 0;
  const [atStart] = useState(seconds);
  if (atStart === 0) return null;
  return atStart > LAST_SECONDS && seconds <= LAST_SECONDS
    ? t("clock.last", { time: inWords(t, LAST_SECONDS) })
    : t("clock.start", { time: inWords(t, atStart) });
}

/** Such as "1 minute 5 seconds", because "1:05" sounds like an hour. */
function inWords(t: TFunction, seconds: number): string {
  const [minutes, rest] = [Math.floor(seconds / 60), seconds % 60];
  return [
    minutes > 0 ? t("time.minutes", { count: minutes }) : "",
    rest > 0 ? t("time.seconds", { count: rest }) : "",
  ]
    .filter(Boolean)
    .join(" ");
}
