import type { Character } from "@whox-that/core/characters";
import { type GameView, RESUME_HOURS } from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";
import { useGameTexts } from "./friend";
import { isWaiting, type Step } from "./step";
import { Button } from "./ui/Button";
import { Portrait } from "./ui/Portrait";

const TURNS = {
  player: { text: "game.yourTurn", colors: "border-blue bg-blue text-white" },
  rival: { text: "game.rivalTurn", colors: "border-orange bg-paper text-ink" },
} as const;

interface BoardHeaderProps {
  view: GameView;
  step: Step;
  isCovered: boolean;
}

/** Whose turn it is and what to do, over the board of a small screen. */
export function BoardHeader({ view, step, isCovered }: BoardHeaderProps) {
  const t = useGameTexts();
  const { text, colors } = TURNS[view.turn];
  // On a phone on its side, only the short names of our rivals fit in one line with the rest.
  const line = view.mode === "human" ? "wrap-anywhere" : "land:flex land:gap-3";
  return (
    <div
      inert={isCovered}
      className={`flex items-center justify-between gap-3 border-b-3 px-4 pt-[max(6px,env(safe-area-inset-top))] pb-1.5 leading-tight land:py-1 ${colors}`}
    >
      <p role={isCovered ? undefined : "status"} className={`min-w-0 ${line}`}>
        <b className="block font-semibold uppercase land:flex-none">{t(text)}</b>
        <span className="text-[15px]">{t(`step.${step}`, { hours: RESUME_HOURS })}</span>
      </p>
      <Counts view={view} rivalName={t("game.rival")} className={`flex-none text-right text-sm ${line}`} />
    </div>
  );
}

interface ChatHeaderProps {
  view: GameView;
  step: Step;
  mine: Character | undefined;
  isShown: boolean;
  /** Only on a small screen, where the chat can be closed. */
  onClose: (() => void) | null;
}

/** The same at the top of the chat, with the player's character. */
export function ChatHeader({ view, step, mine, isShown, onClose }: ChatHeaderProps) {
  const t = useGameTexts();
  const { text, colors } = TURNS[view.turn];
  return (
    <div
      className={`flex min-h-26 flex-none items-center gap-4 border-5 px-[15px] py-3 small:min-h-0 small:gap-3 small:border-0 small:border-b-3 small:px-4 small:pt-[max(6px,env(safe-area-inset-top))] small:pb-1.5 ${colors}`}
    >
      <p role={isShown ? "status" : undefined} className="min-w-0 flex-1 leading-snug wrap-anywhere land:flex land:gap-3">
        <b className="block text-2xl leading-tight font-semibold uppercase small:text-base land:flex-none">{t(text)}</b>
        <span className="small:text-[15px]">{t(`step.${step}`, { hours: RESUME_HOURS })}</span>
      </p>
      {mine && (
        <p className="flex w-24 flex-none flex-col items-center text-center text-[13px] leading-tight small:hidden">
          <Portrait character={mine} className="mb-1 h-13 w-12 text-2xl" />
          <span className="sr-only">{t("game.yourCharacter")}: </span>
          <span className="max-w-full wrap-anywhere">{mine.name}</span>
        </p>
      )}
      {onClose && (
        <Button look="outline" className="flex-none" data-next={isWaiting(step) || undefined} onClick={onClose}>
          {t("game.closeChat")}
        </Button>
      )}
    </div>
  );
}

interface GameMenuProps {
  view: GameView;
  rivalType: GameMessage["rival"]["type"];
  mine: Character | undefined;
  isSmall: boolean;
  onSurrender: () => void;
  onLeave: () => void;
}

/** The line under the header of the chat: which rival plays, the cards up and the ways out of the game. */
export function GameMenu({ view, rivalType, mine, isSmall, onSurrender, onLeave }: GameMenuProps) {
  const t = useGameTexts();
  return (
    <div className="mx-5 flex flex-none flex-wrap items-center gap-x-4 border-b border-line py-1 text-[15px] small:mx-4 tight:hidden">
      {isSmall && mine && (
        <p className="min-w-0 leading-tight wrap-anywhere">
          {t("game.yourCharacter")}: <b className="font-semibold">{mine.name}</b>
          <span className="block">{t(`game.against.${rivalType}`)}</span>
        </p>
      )}
      <Counts view={view} rivalName={t(`game.rivals.${rivalType}`)} className="flex gap-4 small:hidden" />
      <div className="ml-auto flex gap-4">
        {view.own.canSurrender && (
          <Button look="quiet" onClick={onSurrender}>
            {t("game.surrender")}
          </Button>
        )}
        {/* A friend doesn't wait. */}
        {rivalType !== "person" && (
          <Button look="quiet" onClick={onLeave}>
            {t("game.leave")}
          </Button>
        )}
      </div>
    </div>
  );
}

function Counts({ view, rivalName, className }: { view: GameView; rivalName: string; className: string }) {
  const t = useGameTexts();
  return (
    <p className={className}>
      {(
        [
          [t("game.you"), view.own.upCount],
          [rivalName, view.other.upCount],
        ] as const
      ).map(([who, count]) => (
        <span key={who} className="block whitespace-nowrap">
          {/* A long name is complete in the line about the turn. */}
          <span className="inline-block max-w-44 truncate align-bottom small:max-w-24 land:max-w-16">{who}</span>: <b className="font-semibold tabular-nums">{count}</b> {t("game.cardsUp")}
        </span>
      ))}
    </p>
  );
}
