import { useTranslation } from "react-i18next";
import type { Character } from "@whox-that/core/characters";
import {
  type GameSummary,
  type GameView,
  IDLE_AI_TURNS_DRAW,
  type SummaryEntry,
  UNKNOWN_DRAW,
} from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";
import type { ErrorKey } from "./refusals";
import { Button } from "./ui/Button";
import { Portrait } from "./ui/Portrait";
import { SendButton } from "./ui/SendButton";

interface Props {
  game: Pick<GameMessage, "view" | "characters">;
  summary: GameSummary;
  /** The next game is on its way. */
  isEntering: boolean;
  error: ErrorKey | null;
  onAgain: () => void;
  onHome: () => void;
}

/** For the reasons that tell a number of the rules. */
const LIMITS = { times: UNKNOWN_DRAW, turns: IDLE_AI_TURNS_DRAW };

function reasonKey({ result: { winner, reason } }: GameSummary, view: GameView) {
  switch (reason) {
    case "correct_guess":
      return winner === "player" ? "winGuess" : "loseGuess";
    case "surrender":
      return winner === "player" ? "winSurrender" : "loseSurrender";
    case "abandoned":
    case "claimed":
      return winner === "player" ? "winLeft" : "loseLeft";
    case "unknown_answers":
      return view.own.unknownCount >= UNKNOWN_DRAW ? "drawUnknownYou" : "drawUnknownRival";
    case "no_discards":
      return "drawNoCards";
    case "message_limit":
      return "drawMessages";
    case "reported":
      return "reported";
  }
}

export function EndingScreen({ game, summary, isEntering, error, onAgain, onHome }: Props) {
  const { t } = useTranslation();
  const { view, characters } = game;
  const { winner } = summary.result;
  const find = (id: string | null) => characters.find((character) => character.id === id);
  const mismatches = summary.history.filter(
    (entry) => entry.type === "question" && entry.markedAsNotMatching,
  ).length;

  return (
    <main className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-8 pt-8 pb-6 max-[1000px]:px-6 small:mx-auto small:w-full small:max-w-[680px] small:overflow-visible small:px-5 small:pt-5">
        <h1 tabIndex={-1} className="text-[44px] small:text-4xl">
          {t(winner === null ? "end.draw" : winner === "player" ? "end.win" : "end.lose")}
        </h1>
        <p className="mt-2 text-lg">
          {t(`end.why.${reasonKey(summary, view)}`, { count: view.messageLimit ?? 0, ...LIMITS })}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-4">
          <Reveal label={t("game.yourCharacter")} character={find(summary.secrets.player)} />
          <Reveal label={t("end.rivalCharacter")} character={find(summary.secrets.rival)} />
        </div>

        <h2 className="mt-8 text-xl">{t("end.history")}</h2>
        {mismatches > 0 && (
          <p className="mt-2 text-error">{t("end.mismatchCount", { count: mismatches })}</p>
        )}
        {summary.history.length === 0 ? (
          <p className="mt-2">{t("end.emptyHistory")}</p>
        ) : (
          <ol aria-label={t("end.history")} className="mt-2">
            {summary.history.map((entry) => (
              <Entry key={entry.id} entry={entry} nameOf={(id) => find(id)?.name ?? ""} />
            ))}
          </ol>
        )}
      </div>
      <div className="flex flex-none flex-wrap gap-3 border-t border-line bg-paper px-8 py-4 max-[1000px]:px-6 small:sticky small:bottom-0 small:justify-center small:px-5 small:pb-[max(16px,env(safe-area-inset-bottom))]">
        {error && (
          <p role="alert" className="basis-full text-error small:text-center">
            {t(error)}
          </p>
        )}
        <SendButton look="primary" isBlocked={isEntering} className="min-h-12 flex-1 text-lg small:max-w-80" onClick={onAgain}>
          {t("action.playAgain")}
        </SendButton>
        <Button look="outline" className="min-h-12" onClick={onHome}>
          {t("action.home")}
        </Button>
      </div>
    </main>
  );
}

function Reveal({ label, character }: { label: string; character: Character | undefined }) {
  const { t } = useTranslation();
  return (
    <figure aria-label={label} className="min-w-0">
      {character && <Portrait character={character} className="h-44 w-full max-w-40 text-6xl small:h-36 land:h-28 land:max-w-28" />}
      <figcaption className="mt-2 leading-tight">
        <span className="block text-[15px] text-muted">{label}</span>
        <span className="block text-lg font-semibold wrap-anywhere">
          {character?.name ?? t("end.notChosen")}
        </span>
      </figcaption>
    </figure>
  );
}

function Entry({ entry, nameOf }: { entry: SummaryEntry; nameOf: (id: string) => string }) {
  const { t } = useTranslation();
  const isMine = entry.side === "player";
  const frame = `border-t border-line py-3 wrap-anywhere`;
  if (entry.type === "guess") {
    return (
      <li className={frame}>
        <span className="block text-[15px] text-muted">
          {t(isMine ? "end.youGuessed" : "end.rivalGuessed")}
        </span>
        <span className="font-semibold">{nameOf(entry.character)}</span>
        {": "}
        {t(entry.correct ? "end.right" : "end.wrong")}
      </li>
    );
  }
  const { outcome } = entry;
  return (
    <li className={`${frame} ${entry.markedAsNotMatching ? "border-l-4 border-l-error pl-3" : ""}`}>
      <span className="block text-[15px] text-muted">{t(isMine ? "end.youAsked" : "end.rivalAsked")}</span>
      <span className="block font-semibold">{entry.text}</span>
      {entry.answers.map((answer, index) => (
        <span key={index} className="block">
          {t(index === 0 ? "end.answer" : "end.betterAnswer")}: {answer}
        </span>
      ))}
      {(outcome === "unknown" || outcome === "unclear" || outcome === "unanswered") && (
        <span className="block">{t(`end.${outcome}`)}</span>
      )}
      {entry.markedAsNotMatching && (
        <span className="mt-1 block font-semibold text-error">{t("end.mismatch")}</span>
      )}
    </li>
  );
}
