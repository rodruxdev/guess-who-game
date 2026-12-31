import type { TFunction } from "i18next";
import type { Character } from "@whox-that/core/characters";
import { type GameView, RESUME_HOURS } from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";
import { useGameTexts } from "./friend";
import { isWaiting, type Step } from "./step";
import { StepClock } from "./StepClock";
import { Button } from "./ui/Button";
import { Portrait } from "./ui/Portrait";

const TURNS = {
  player: { text: "game.yourTurn", colors: "border-blue bg-blue text-white" },
  rival: { text: "game.rivalTurn", colors: "border-orange bg-paper text-ink" },
} as const;

/** What to do now. After the answer of a friend it is there too, because the chat of a small screen may be closed. */
function stepText(t: TFunction, { history }: GameView, step: Step): string {
  const last = history.at(-1);
  if (step === "lower" && last?.type === "ready" && last.answer) {
    return t("step.lowerAfter", { answer: t(`action.${last.answer}`) });
  }
  return t(`step.${step}`, { hours: RESUME_HOURS });
}

interface BoardHeaderProps {
  view: GameView;
  step: Step;
  /** Whose time has just been over. Without it, the eyes would only see that the turn has changed. */
  timeOver: string | null;
  isCovered: boolean;
}

/** Whose turn it is and what to do, over the board of a small screen. */
export function BoardHeader({ view, step, timeOver, isCovered }: BoardHeaderProps) {
  const t = useGameTexts();
  const { text, colors } = TURNS[view.turn];
  // On a phone on its side, only the short names of our rivals fit in one line with the rest.
  const isFriend = view.mode === "human";
  const line = isFriend ? "wrap-anywhere" : "land:flex land:gap-3";
  return (
    <div
      inert={isCovered}
      className={`flex items-center justify-between gap-3 border-b-3 px-4 pt-[max(6px,env(safe-area-inset-top))] pb-1.5 leading-tight land:py-1 ${colors}`}
    >
      <p role={isCovered ? undefined : "status"} className={`min-w-0 ${line}`}>
        <b className="block font-semibold uppercase land:flex-none">{t(text)}</b>
        {timeOver && (
          // In the place of the step, so nothing covers the cards or moves them. GameScreen says it to a screen reader.
          <span
            aria-hidden="true"
            className={`mt-0.5 inline-block rounded-[5px] px-1.5 text-[15px] font-semibold ${
              view.turn === "player" ? "bg-paper text-ink" : "bg-ink text-white"
            }`}
          >
            {timeOver}
          </span>
        )}
        {/* A long name between the buttons and the clock would leave no board. A screen reader still says it all. */}
        <span className={timeOver ? "sr-only" : `text-[15px] ${isFriend ? "land:line-clamp-3" : ""}`}>
          {stepText(t, view, step)}
        </span>
      </p>
      <div className="flex flex-none flex-col items-end gap-0.5">
        <StepClock view={view} className="-mr-1.5" />
        <Counts view={view} rivalName={t("game.rival")} className={`text-right text-sm ${line}`} />
      </div>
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
      <div className="min-w-0 flex-1 leading-snug">
        {/* The text goes around it, so a long name still has room. */}
        <StepClock view={view} className="float-right ml-2" />
        <p role={isShown ? "status" : undefined} className="wrap-anywhere land:flex land:gap-3">
          <b className="block text-2xl leading-tight font-semibold uppercase small:text-base land:flex-none">
            {t(text)}
          </b>
          <span className="small:text-[15px]">{stepText(t, view, step)}</span>
        </p>
      </div>
      {mine && <OwnCharacter character={mine} />}
      {onClose && (
        <Button look="outline" className="flex-none" data-next={isWaiting(step) || undefined} onClick={onClose}>
          {t("game.closeChat")}
        </Button>
      )}
    </div>
  );
}

/** Only on a large screen. On a small one, GameMenu says who it is. */
function OwnCharacter({ character }: { character: Character }) {
  const t = useGameTexts();
  return (
    <p className="flex w-24 flex-none flex-col items-center text-center text-[13px] leading-tight small:hidden">
      <Portrait character={character} className="mb-1 h-13 w-12 text-2xl" />
      <span className="sr-only">{t("game.yourCharacter")}: </span>
      <span className="max-w-full wrap-anywhere">{character.name}</span>
    </p>
  );
}

/**
 * The top of a game on a call. It has no color, because nobody has the turn. A small screen leaves this place to the
 * board: GameMenu and the first line of the guesses say the same.
 */
export function CallHeader({ mine }: Pick<ChatHeaderProps, "mine">) {
  const t = useGameTexts();
  return (
    <div className="flex min-h-26 flex-none items-center gap-4 border-b-3 border-line px-5 py-3 small:hidden">
      <p className="min-w-0 flex-1 leading-snug">
        <b className="block text-2xl leading-tight font-semibold uppercase">{t("call.title")}</b>
        <span>{t("call.help")}</span>
      </p>
      {mine && <OwnCharacter character={mine} />}
    </div>
  );
}

interface GameMenuProps {
  view: GameView;
  rivalType: GameMessage["rival"]["type"];
  mine: Character | undefined;
  isSmall: boolean;
  onSurrender: () => void;
  /** Null with a friend, who doesn't wait. */
  onLeave: (() => void) | null;
  /** Only with a friend: leaves the game and reports them. */
  onReport: (() => void) | null;
}

/** The line under the header of the chat: which rival plays, the cards up and the ways out of the game. */
export function GameMenu({ view, rivalType, mine, isSmall, onSurrender, onLeave, onReport }: GameMenuProps) {
  const t = useGameTexts();
  return (
    <div className="mx-5 flex flex-none flex-wrap items-center gap-x-4 border-b border-line py-1 text-[15px] small:mx-4 tight:hidden">
      {isSmall && mine && (
        <div className={`min-w-0 leading-tight wrap-anywhere ${view.callMode ? "basis-full" : ""}`}>
          {t("game.yourCharacter")}: <b className="font-semibold">{mine.name}</b>
          {view.callMode ? (
            // There is no line over the board for them.
            <Counts view={view} rivalName={t("game.rival")} className="flex flex-wrap gap-x-4" />
          ) : (
            <p>{t(`game.against.${rivalType}`)}</p>
          )}
        </div>
      )}
      <Counts view={view} rivalName={t(`game.rivals.${rivalType}`)} className="flex gap-4 small:hidden" />
      <div className="ml-auto flex gap-4">
        {view.own.canSurrender && (
          <Button look="quiet" onClick={onSurrender}>
            {t("game.surrender")}
          </Button>
        )}
        {onReport && (
          <Button look="quiet" onClick={onReport}>
            {t("reportFriend.leave")}
          </Button>
        )}
        {onLeave && (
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
