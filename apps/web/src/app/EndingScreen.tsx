import { type ReactNode, useState } from "react";
import type { Character } from "@whox-that/core/characters";
import {
  CLAIM_MISSED_TURNS,
  type GameSummary,
  type GameView,
  IDLE_AI_TURNS_DRAW,
  type SummaryEntry,
  UNKNOWN_DRAW,
} from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";
import { questionText } from "@whox-that/core/shared";
import { answersToReport, type RivalAnswer } from "./answers";
import { useGameTexts, useLanguage } from "./friend";
import type { ErrorKey } from "./refusals";
import { ReportButton } from "./ReportButton";
import { ReportDialog } from "./ReportDialog";
import { Portrait } from "./ui/Portrait";
import { SendButton } from "./ui/SendButton";
import type { Reports } from "./useReports";

interface Props {
  game: Pick<GameMessage, "view" | "characters" | "messages" | "hasAiAnswers">;
  summary: GameSummary;
  /** The next game is on its way. */
  isEntering: boolean;
  error: ErrorKey | null;
  reports: Reports;
  /** The game isn't in the server any more, or another place has it. */
  isClosed: boolean;
  /** No report can be sent now. The next game doesn't need it. */
  isBlocked: boolean;
  isLost: boolean;
  onAgain: () => void;
  /** With a friend, instead of "Play again". */
  rematch?: ReactNode;
  /** The person is already leaving. */
  isLeaving?: boolean;
  onHome: () => void;
}

/** For the reasons that tell a number of the rules. */
const LIMITS = { times: UNKNOWN_DRAW, turns: IDLE_AI_TURNS_DRAW };

function reasonKey({ result: { winner, reason, reportedBy } }: GameSummary, view: GameView) {
  switch (reason) {
    case "correct_guess":
      return winner === "player" ? "winGuess" : "loseGuess";
    case "surrender":
      return winner === "player" ? "winSurrender" : "loseSurrender";
    case "abandoned":
      return "drawLeft";
    case "claimed":
      // The other one went away, or was there and missed too many turns.
      if (winner === "player") return view.other.missedTurns >= CLAIM_MISSED_TURNS ? "winIdle" : "winClaimed";
      return view.own.missedTurns >= CLAIM_MISSED_TURNS ? "loseIdle" : "loseClaimed";
    case "unknown_answers":
      return view.own.unknownCount >= UNKNOWN_DRAW ? "drawUnknownYou" : "drawUnknownRival";
    case "no_discards":
      return "drawNoCards";
    case "message_limit":
      return "drawMessages";
    case "reported":
      return reportedBy === "rival" ? "reportedYou" : "reported";
  }
}

export function EndingScreen(props: Props) {
  const { game, summary, isEntering, error, reports, isClosed, isBlocked, isLost, onAgain, onHome } = props;
  const { rematch, isLeaving = false } = props;
  const t = useGameTexts();
  const { view, characters } = game;
  const { winner, reason } = summary.result;
  const [reporting, setReporting] = useState<RivalAnswer | null>(null);
  const answers = answersToReport(game);
  const reportButtonFor = (questionId: number, index: number) => {
    const answer = answers.find((one) => one.questionId === questionId && one.index === index);
    if (!answer) return null;
    const isReported = reports.isReported(answer.messageId);
    if (isClosed && !isReported) return null;
    return <ReportButton answer={answer} isReported={isReported} onClick={() => setReporting(answer)} />;
  };
  const find = (id: string | null) => characters.find((character) => character.id === id);
  const historyTitle = t(view.callMode ? "call.guesses" : "end.history");
  const mismatches = summary.history.filter(
    (entry) => entry.type === "question" && entry.markedAsNotMatching,
  ).length;

  return (
    <main className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-8 pt-8 pb-6 max-[1000px]:px-6 small:mx-auto small:w-full small:max-w-[680px] small:overflow-visible small:px-5 small:pt-5">
        <h1 tabIndex={-1} className="text-[44px] small:text-4xl">
          {t(reason === "reported" ? "end.over" : `end.${winner === null ? "draw" : winner === "player" ? "win" : "lose"}`)}
        </h1>
        <p className="mt-2 text-lg wrap-anywhere">
          {t(`end.why.${reasonKey(summary, view)}`, { count: view.messageLimit ?? 0, ...LIMITS })}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-4">
          <Reveal label={t("game.yourCharacter")} character={find(summary.secrets.player)} />
          <Reveal label={t("end.rivalCharacter")} character={find(summary.secrets.rival)} />
        </div>

        <h2 className="mt-8 text-xl">{historyTitle}</h2>
        {mismatches > 0 && (
          <p className="mt-2 text-error">{t("end.mismatchCount", { count: mismatches })}</p>
        )}
        {summary.history.length === 0 ? (
          <p className="mt-2">{t(view.callMode ? "end.noGuesses" : "end.emptyHistory")}</p>
        ) : (
          <ol aria-label={historyTitle} className="mt-2">
            {summary.history.map((entry) => (
              <Entry
                key={entry.id}
                entry={entry}
                nameOf={(id) => find(id)?.name ?? ""}
                noteFor={(index) => reportButtonFor(entry.id, index)}
              />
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
        {rematch ?? (
          <SendButton look="primary" isBlocked={isEntering} className="min-h-12 flex-1 text-lg small:max-w-80" onClick={onAgain}>
            {t("action.playAgain")}
          </SendButton>
        )}
        <SendButton look="outline" isBlocked={isLeaving} className="min-h-12 self-start" onClick={onHome}>
          {t("action.home")}
        </SendButton>
      </div>
      {reporting && (
        <ReportDialog
          answer={reporting}
          isBlocked={isBlocked}
          isLost={isLost}
          onReport={reports.report}
          onClose={() => setReporting(null)}
        />
      )}
    </main>
  );
}

function Reveal({ label, character }: { label: string; character: Character | undefined }) {
  const t = useGameTexts();
  return (
    <figure aria-label={label} className="min-w-0">
      {character && <Portrait character={character} className="h-44 w-full max-w-40 text-6xl small:h-36 land:h-28 land:max-w-28" />}
      <figcaption className="mt-2 leading-tight wrap-anywhere">
        <span className="block text-[15px] text-muted">{label}</span>
        <span className="block text-lg font-semibold">
          {character?.name ?? t("end.notChosen")}
        </span>
      </figcaption>
    </figure>
  );
}

interface EntryProps {
  entry: SummaryEntry;
  nameOf: (id: string) => string;
  /** What goes next to each answer. */
  noteFor: (index: number) => ReactNode;
}

function Entry({ entry, nameOf, noteFor }: EntryProps) {
  const t = useGameTexts();
  const language = useLanguage();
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
  const asker = <span className="block text-[15px] text-muted">{t(isMine ? "end.youAsked" : "end.rivalAsked")}</span>;
  if (entry.type === "ready") {
    return (
      <li className={frame}>
        {asker}
        <span className="block font-semibold">{questionText(entry.question, language)}</span>
        {entry.answer === null ? t("end.unanswered") : `${t("end.answer")}: ${t(`action.${entry.answer}`)}`}
      </li>
    );
  }
  const { outcome } = entry;
  return (
    <li className={`${frame} ${entry.markedAsNotMatching ? "border-l-4 border-l-error pl-3" : ""}`}>
      {asker}
      <span className="block font-semibold">{entry.text}</span>
      {entry.answers.map((answer, index) => (
        <span key={index} className="flex items-center justify-between gap-3">
          <span className="min-w-0">
            {t(index === 0 ? "end.answer" : "end.betterAnswer")}: {answer}
          </span>
          {noteFor(index)}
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
