import { type ComponentProps, type FormEvent, type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { TRANSLATIONS } from "../i18n";
import { SYMBOL_AUTHOR, usesSymbolFiles } from "../scene/light";
import { ROOM_CODE_LENGTH } from "@whox-that/core/protocol";
import { type Language, LANGUAGES } from "@whox-that/core/shared";
import type { Opponent, SessionSnapshot } from "../session";
import { type ErrorKey, refusalKey } from "./refusals";
import { isRoomCode } from "./roomCode";
import { RoomCodeField } from "./RoomCodeField";
import { APP_TITLE } from "./title";
import { Button } from "./ui/Button";
import { SendButton } from "./ui/SendButton";
import type { AccountNews } from "./useAccount";
import { WritingDialog } from "./WritingDialog";

interface Props {
  language: Language;
  me: SessionSnapshot["me"];
  /** The game is on its way. */
  isEntering: boolean;
  /** Why the last game couldn't start. */
  error: ErrorKey | null;
  /** What has just happened with the account. */
  news: AccountNews | null;
  onLanguage: (language: Language) => void;
  /** The person may have to read something before it. */
  onNewGame: (opponent: Opponent) => void;
  /** Goes back to the unfinished game or to the room. */
  onResume: () => void;
  onCreateRoom: () => void;
  /** Opens the form, with this code. */
  onJoinRoom: (code: string) => void;
  /** After `me` has failed. */
  onAskAgain: () => void;
  onSignIn: () => void;
  onAccount: () => void;
}

export function HomeScreen(props: Props) {
  const { language, me, isEntering, error, news, onLanguage, onNewGame, onResume, onAskAgain } = props;
  const { onCreateRoom, onJoinRoom, onSignIn, onAccount } = props;
  const { t } = useTranslation();
  const [isReading, setReading] = useState(false);
  const [code, setCode] = useState("");
  const mainNoteId = useId();
  const [isCodeWrong, setCodeWrong] = useState(false);
  // Without an answer nobody knows it, so there is no button for the account.
  const who = me?.ok ? me.value : null;
  const returnTo = who?.returnTo ?? null;
  const canResume = returnTo !== null;
  const isRoom = returnTo !== null && "roomCode" in returnTo;
  // Without knowing if there is an unfinished game, a new one could end it without a warning.
  const hasFailed = me?.ok === false;
  const aiGamesLeft = who?.aiGamesLeft ?? null;
  /** The orange button. A new game ends the unfinished one, so continuing it goes first. */
  const main = canResume ? "resume" : aiGamesLeft === 0 ? "simple" : "ai";
  /** Why nothing can start now. It takes the place of the note of the main button, and is about all of them. */
  const waiting = isEntering ? t("home.entering") : me === null ? t("home.asking") : null;
  const propsOf = (name: typeof main, note: string | null) => ({
    isMain: name === main,
    isBlocked: waiting !== null,
    note: name === main ? (waiting ?? note) : note,
    ...(name === main && { noteId: mainNoteId }),
    ...(waiting !== null && { "aria-describedby": mainNoteId }),
  });
  const join = (event: FormEvent) => {
    event.preventDefault();
    const isRight = isRoomCode(code);
    setCodeWrong(!isRight);
    if (isRight) onJoinRoom(code);
  };

  return (
    <div className="flex min-h-0 flex-col gap-6 overflow-y-auto px-10 pt-5 pb-6 max-[1000px]:px-6 small:overflow-visible small:px-5 small:pt-3 small:pb-4 land:overflow-y-auto">
      <header className="flex items-center justify-between gap-4">
        <div role="group" aria-label={t("languageGroup")} className="-ml-3 flex">
          {LANGUAGES.map((option) => (
            <button
              key={option}
              type="button"
              lang={option}
              // Starts with the text that is shown, so saying it also works with voice control.
              aria-label={`${option}, ${TRANSLATIONS[option].languageName}`}
              aria-pressed={option === language}
              onClick={() => onLanguage(option)}
              className="min-h-11 min-w-11 border-b-3 border-transparent text-muted uppercase hover:text-ink aria-pressed:border-orange aria-pressed:text-ink"
            >
              {option}
            </button>
          ))}
        </div>
        {who?.type === "guest" && who.signIn.length > 0 && (
          <Button look="outline" onClick={onSignIn}>
            {t("home.signIn")}
          </Button>
        )}
        {who?.type === "account" && (
          <Button
            look="outline"
            className="max-w-44 truncate"
            aria-label={who.name === null ? undefined : `${who.name}, ${t("account.yours")}`}
            onClick={onAccount}
          >
            {who.name ?? t("account.yours")}
          </Button>
        )}
      </header>

      <main className="my-auto grid gap-7 small:gap-5">
        <div className="isolate">
          <h1
            tabIndex={-1}
            className="relative mr-3 mb-7 w-fit rounded-lg border-4 border-blue bg-paper px-6 py-4 text-[clamp(34px,3.2vw,48px)] whitespace-nowrap leading-none before:absolute before:inset-0 before:-z-10 before:translate-x-4 before:translate-y-4 before:rounded-lg before:border-4 before:border-orange small:mb-6 small:px-4 small:py-2.5 small:text-4xl"
          >
            {APP_TITLE}
          </h1>
          <p className="max-w-[40ch] text-lg">{t("home.pitch")}</p>
          {/* Always there, or a screen reader could miss its text. */}
          <p role="status" className="border-l-4 border-blue pl-3 font-semibold not-empty:mt-4">
            {news && t(`account.${news}`)}
          </p>
        </div>

        <div className="grid gap-3">
          {canResume && (
            <PlayButton
              {...propsOf("resume", t(isRoom ? "home.backToRoomNote" : "home.continueNote"))}
              onClick={onResume}
            >
              {t(isRoom ? "home.backToRoom" : "home.continue")}
            </PlayButton>
          )}
          <p role="alert" className="text-error empty:hidden">
            {hasFailed ? t(refusalKey(me) ?? "error.server") : error && t(error)}
          </p>
          {/* The same button for both, so it keeps the focus. */}
          <PlayButton
            {...propsOf("ai", aiGamesLeft === null ? null : t("home.aiLeft", { count: aiGamesLeft }))}
            onClick={hasFailed ? onAskAgain : () => onNewGame("ai")}
          >
            {t(hasFailed ? "action.retry" : "home.playAi")}
          </PlayButton>
          {!hasFailed && (
            <PlayButton {...propsOf("simple", t("home.playSimpleNote"))} onClick={() => onNewGame("simple")}>
              {t("home.playSimple")}
            </PlayButton>
          )}
          <Button look="outline" className="min-h-12 text-lg" onClick={onCreateRoom}>
            {t("home.friend")}
          </Button>
          <form onSubmit={join} className="mt-1">
            <RoomCodeField
              code={code}
              error={isCodeWrong ? t("room.badCode", { count: ROOM_CODE_LENGTH }) : null}
              onCode={(next) => {
                setCode(next);
                setCodeWrong(false);
              }}
            >
              <Button look="outline" type="submit" className="flex-none">
                {t("home.join")}
              </Button>
            </RoomCodeField>
          </form>
        </div>
      </main>

      <footer className="text-[13px] leading-snug text-muted">
        <Button look="quiet" className="mb-1 -ml-1 text-left text-[15px]" onClick={() => setReading(true)}>
          {t("writing.title")}
        </Button>
        <p>{t("home.footer")}</p>
        {usesSymbolFiles && (
          <p className="mt-1 text-[10px]">
            {t("home.symbols")}{" "}
            <a className="underline" href={SYMBOL_AUTHOR.url} target="_blank" rel="noreferrer">
              {t("home.symbolsAuthor", { name: SYMBOL_AUTHOR.name })}
            </a>
          </p>
        )}
      </footer>

      {isReading && <WritingDialog onClose={() => setReading(false)} />}
    </div>
  );
}

interface PlayButtonProps extends Omit<ComponentProps<typeof SendButton>, "look"> {
  isMain: boolean;
  note: ReactNode;
  noteId?: string;
}

/** A way to play, with a short note under it. */
function PlayButton({ isMain, note, noteId, ...props }: PlayButtonProps) {
  const ownId = useId();
  const id = noteId ?? ownId;
  return (
    <div className="grid gap-1.5">
      <SendButton
        aria-describedby={id}
        {...props}
        look={isMain ? "primary" : "outline"}
        className={isMain ? "min-h-14 text-xl" : "min-h-12 text-lg"}
      />
      <p id={id} className="text-[15px] text-muted empty:hidden">
        {note}
      </p>
    </div>
  );
}
