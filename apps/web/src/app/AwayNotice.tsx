import type { GameView } from "@whox-that/core/game";
import { useGameTexts } from "./friend";
import { isAway } from "./step";
import { clockText, useSecondsLeft } from "./timeLeft";
import { SendButton } from "./ui/SendButton";

interface Props {
  view: GameView;
  /** Nothing can be sent now. */
  isBlocked: boolean;
  onClaim: () => void;
}

/** The friend isn't there, or doesn't play. After some time, the person can win. */
export function AwayNotice({ view, isBlocked, onClaim }: Props) {
  const t = useGameTexts();
  const { claimWinAt } = view;
  const seconds = useSecondsLeft(claimWinAt);
  if (!isAway(view)) return null;
  const canClaim = seconds === 0;
  return (
    <div className="flex flex-none flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b-3 border-orange bg-paper px-5 py-2 text-[15px] leading-snug small:px-4 land:py-1">
      {/* The chat says it when it happens, and nobody wants to hear each second. */}
      {!canClaim && (
        <p className="min-w-0 flex-1 basis-52 wrap-anywhere">
          {seconds === null ? t("away.now") : t("away.wait", { time: clockText(seconds) })}
        </p>
      )}
      <p aria-live="polite" className="min-w-0 flex-1 basis-52 wrap-anywhere empty:hidden">
        {canClaim && t(claimWinAt === 0 ? "away.idle" : "away.canClaim")}
      </p>
      {canClaim && (
        <SendButton look="outline" isBlocked={isBlocked} onClick={onClaim}>
          {t("away.claim")}
        </SendButton>
      )}
    </div>
  );
}
