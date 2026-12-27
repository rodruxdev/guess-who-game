import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type GameView,
  type PlayerAction,
  type RejectionCode,
  RESUME_HOURS,
  UNKNOWN_DRAW,
} from "../game";
import type { GameSession, SessionSnapshot } from "../session";
import { Composer } from "./chat/Composer";
import { MessageList } from "./chat/MessageList";
import { messageText } from "./chat/messageText";
import { GuessDialog } from "./GuessDialog";
import { useBackToClose, useVisibleArea } from "./hooks";
import { stepOf, writingAt } from "./step";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Portrait } from "./ui/Portrait";

interface Props {
  session: GameSession;
  snapshot: SessionSnapshot;
  view: GameView;
  isSmall: boolean;
  isChatOpen: boolean;
  onChatOpen: (isOpen: boolean) => void;
}

type OpenDialog =
  | { type: "leave" | "surrender" }
  | { type: "guess"; ids: readonly string[]; fromQuestion: boolean };

type ErrorKey = "error.namesOwn" | "error.guessNeeded" | "error.tooLong" | "error.refused";

/** What the player can fix in the text. Anything else is "error.refused". */
const ERRORS: Partial<Record<RejectionCode, ErrorKey>> = {
  names_secret: "error.namesOwn",
  guess_needs_confirmation: "error.guessNeeded",
  message_too_long: "error.tooLong",
};

/** The second click of a double click would press the button that took the place of the first. */
const once = (action: () => void) => (event: MouseEvent) => {
  if (event.detail < 2) action();
};

export function GameScreen({ session, snapshot, view, isSmall, isChatOpen, onChatOpen }: Props) {
  const { t } = useTranslation();
  const { characters, messages, rivalTyping } = snapshot;
  const step = stepOf(view, snapshot.error);
  const writing = writingAt(step);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [drafts, setDrafts] = useState({ question: "", answer: "" });
  const [error, setError] = useState<ErrorKey | null>(null);
  const [seenCount, setSeenCount] = useState(messages.length);
  const isCovering = isSmall && isChatOpen;
  const isChatShown = !isSmall || isChatOpen;

  const chat = useRef<HTMLElement>(null);
  const bar = useRef<HTMLDivElement>(null);

  const closeChat = () => {
    setSeenCount(messages.length);
    onChatOpen(false);
  };
  useBackToClose(isCovering, closeChat);
  useVisibleArea(chat, isCovering);

  useEffect(() => {
    if (!isCovering || dialog) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setSeenCount(messages.length);
      onChatOpen(false);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [isCovering, dialog, messages.length, onChatOpen]);

  /* Opening and closing the chat takes the focus along. */
  const focusedForThem = useRef<Element | null>(null);
  const focusNext = (scope: HTMLElement | null) => {
    const target = scope?.querySelector<HTMLElement>("[data-next]") ?? null;
    target?.focus();
    focusedForThem.current = target;
  };
  const wasCovering = useRef(isCovering);
  useEffect(() => {
    if (wasCovering.current === isCovering) return;
    wasCovering.current = isCovering;
    if (isSmall) focusNext(isCovering ? chat.current : bar.current);
  }, [isCovering, isSmall]);

  /* A control that disappears after its step, or a field that closes, leaves the focus nowhere useful. */
  useEffect(() => {
    if (dialog) return;
    const { activeElement } = document;
    const isLost = activeElement === null || activeElement === document.body;
    const isClosedField = activeElement instanceof HTMLTextAreaElement && activeElement.readOnly;
    const isStale = activeElement === focusedForThem.current && !activeElement?.matches("[data-next]");
    if (isLost || isClosedField || isStale) focusNext(isChatShown ? chat.current : bar.current);
    // While the rival acts there is no next control, so the message field keeps the place.
    if (document.activeElement === document.body) chat.current?.querySelector("textarea")?.focus();
  }, [step, dialog, isChatShown]);

  const send = (action: PlayerAction): boolean => {
    const result = session.act(action);
    if (result.ok) {
      setError(null);
      return true;
    }
    const { code, characters: named } = result.rejection;
    setError(ERRORS[code] ?? "error.refused");
    if (named) setDialog({ type: "guess", ids: named, fromQuestion: true });
    return false;
  };
  const sendDraft = () => {
    if (!writing) return;
    const text = drafts[writing].trim();
    const isSent = send(writing === "question" ? { type: "ask", text } : { type: "answer", text });
    if (isSent) setDrafts({ ...drafts, [writing]: "" });
  };
  const accept = () => {
    if (send({ type: "accept" }) && isSmall) closeChat();
  };
  const guess = (character: string) => {
    if (dialog?.type === "guess" && dialog.fromQuestion) setDrafts({ ...drafts, question: "" });
    setDialog(null);
    // The result of the guess is told in the chat.
    if (send({ type: "guess", character }) && isSmall) onChatOpen(true);
  };
  const openGuess = (ids: readonly string[]) => setDialog({ type: "guess", ids, fromQuestion: false });

  const lastUp = characters.find(({ id }) =>
    view.own.cards.some(({ character, down }) => character === id && !down),
  );
  const mine = characters.find(({ id }) => id === view.own.secret);
  const turnText = t(view.turn === "player" ? "game.yourTurn" : "game.rivalTurn");
  const isRivalTurn = view.turn === "rival";
  const turnColors = isRivalTurn ? "border-orange bg-paper text-ink" : "border-blue bg-blue text-white";
  const unread = isChatShown
    ? 0
    : messages.slice(seenCount).filter(({ role }) => role === "rival").length;
  const news = messages.filter(({ role }) => role !== "player").at(-1);

  const endTurnButton = (look: "primary" | "outline") => (
    <Button
      key="end"
      look={look}
      className="min-h-12"
      data-next={look === "primary" || undefined}
      onClick={once(() => send({ type: "endTurn" }))}
    >
      {t("action.endTurn")}
    </Button>
  );
  const guessButton = (
    <Button
      key="guess"
      look="outline"
      className="min-h-12"
      onClick={() => openGuess(characters.map(({ id }) => id))}
    >
      {t("action.guess")}
    </Button>
  );
  const guessLastButton = lastUp && (
    <Button
      key="last"
      look="primary"
      className="min-h-12 wrap-anywhere"
      data-next
      onClick={once(() => openGuess([lastUp.id]))}
    >
      {t("action.guessName", { name: lastUp.name })}
    </Button>
  );
  const retryButton = (
    <Button key="retry" look="primary" className="min-h-12" data-next onClick={once(session.retry)}>
      {t("action.retry")}
    </Button>
  );

  /** The options of the step, next to the field. At most one is orange. */
  const options = (): ReactNode => {
    switch (step) {
      case "ask":
      case "askAgain":
        return (
          <>
            {guessButton}
            {endTurnButton("outline")}
          </>
        );
      case "review":
        return (
          <>
            {guessButton}
            {endTurnButton("outline")}
            <Button key="better" look="outline" onClick={once(() => send({ type: "requestBetter" }))}>
              {t("action.better", { count: view.requestsLeft })}
            </Button>
            <Button key="accept" look="primary" data-next onClick={once(accept)}>
              {t("action.accept")}
            </Button>
          </>
        );
      case "lower":
      case "lastCard":
        // On a small screen the chat covers the cards, so the way on is back to them.
        if (isSmall) {
          return (
            <Button key="board" look="primary" data-next onClick={once(closeChat)}>
              {t("action.toBoard")}
            </Button>
          );
        }
        return step === "lower" ? (
          <>
            {guessButton}
            {endTurnButton("primary")}
          </>
        ) : (
          <>
            {endTurnButton("outline")}
            {guessLastButton}
          </>
        );
      case "answer":
      case "answerBetter":
        return (
          <>
            {view.own.canSurrender && (
              <p className="w-full text-[15px] text-muted">
                {t("surrenderOffer", { count: view.own.unknownCount, limit: UNKNOWN_DRAW })}
              </p>
            )}
            {(["yes", "no"] as const).map((word) => (
              <Button
                key={word}
                look="outline"
                onClick={once(() => send({ type: "answer", text: t(`action.${word}`) }))}
              >
                {t(`action.${word}`)}
              </Button>
            ))}
            <Button look="outline" onClick={once(() => send({ type: "dontKnow" }))}>
              {t("action.dontKnow")}
            </Button>
            {view.clarificationsLeft > 0 && (
              <Button look="outline" onClick={once(() => send({ type: "askToClarify" }))}>
                {t("action.clarify", { count: view.clarificationsLeft })}
              </Button>
            )}
          </>
        );
      case "failed":
        return retryButton;
      default:
        return null;
    }
  };

  /** The board's own buttons on a small screen. The first one is the next step. */
  const boardButtons = (): ReactNode => {
    const canSkip = ["ask", "askAgain", "review"].includes(step);
    const isMain = !["lower", "lastCard", "failed"].includes(step);
    const isWaiting = ["waitAnswer", "waitBetter", "rivalThinks", "rivalLowers"].includes(step);
    return (
      <>
        {step === "lower" && (
          <>
            {endTurnButton("primary")}
            {guessButton}
          </>
        )}
        {step === "lastCard" && (
          <>
            {guessLastButton}
            {endTurnButton("outline")}
          </>
        )}
        {step === "failed" && retryButton}
        <Button
          key="chat"
          look={isMain && !isWaiting ? "primary" : "outline"}
          // With two more buttons, the main one takes its own line on a portrait phone.
          className={canSkip ? "min-h-12 basis-full! land:basis-auto!" : "min-h-12"}
          data-next={isMain || undefined}
          onClick={() => onChatOpen(true)}
        >
          {t(`next.${step}`)}
          {unread > 0 && (
            <>
              <span
                aria-hidden="true"
                className="ml-2 inline-grid size-6 place-items-center rounded-[5px] bg-ink text-sm text-white"
              >
                {unread}
              </span>
              <span className="sr-only">, {t("next.unread", { count: unread })}</span>
            </>
          )}
        </Button>
        {canSkip && (
          <>
            {guessButton}
            {endTurnButton("outline")}
          </>
        )}
      </>
    );
  };

  return (
    <main className="contents">
      <h1 tabIndex={-1} className="sr-only">
        {t("game.title")}
      </h1>

      {isSmall && (
        <>
          <div
            inert={isCovering}
            className={`row-start-1 flex items-center justify-between gap-3 border-b-3 px-4 pt-[max(6px,env(safe-area-inset-top))] pb-1.5 leading-tight land:py-1 ${turnColors}`}
          >
            <p role={isCovering ? undefined : "status"} className="min-w-0 land:flex land:gap-3">
              <b className="block font-semibold uppercase">{turnText}</b>
              <span className="text-[15px]">{t(`step.${step}`)}</span>
            </p>
            <Counts view={view} className="flex-none text-right text-sm land:flex land:gap-3" />
          </div>
          <div
            ref={bar}
            inert={isCovering}
            className="row-start-3 flex flex-wrap gap-2 bg-paper px-4 pt-2 pb-[max(10px,env(safe-area-inset-bottom))] *:flex-1 land:*:flex-auto land:col-start-2 land:row-start-1 land:flex-nowrap land:px-3 land:py-1 land:whitespace-nowrap"
          >
            {boardButtons()}
          </div>
          <p aria-live="polite" className="sr-only">
            {!isChatOpen && news ? messageText(t, news) : ""}
          </p>
        </>
      )}

      <section
        ref={chat}
        aria-label={t("game.chat")}
        inert={!isChatShown}
        style={{ visibility: isChatShown ? "visible" : "hidden" }}
        className="@container-size/chat flex min-h-0 min-w-0 flex-col bg-paper small:fixed small:inset-x-0 small:top-0 small:z-10 small:h-dvh small:shadow-[0_0_0_100vmax_var(--color-paper)]"
      >
        <div
          className={`flex min-h-26 flex-none items-center gap-4 border-5 px-[15px] py-3 small:min-h-0 small:gap-3 small:border-0 small:border-b-3 small:px-4 small:pt-[max(6px,env(safe-area-inset-top))] small:pb-1.5 ${turnColors}`}
        >
          <p role={isChatShown ? "status" : undefined} className="min-w-0 flex-1 leading-snug land:flex land:gap-3">
            <b className="block text-2xl leading-tight font-semibold uppercase small:text-base">{turnText}</b>
            <span className="small:text-[15px]">{t(`step.${step}`)}</span>
          </p>
          {mine && (
            <p className="flex w-24 flex-none flex-col items-center text-center text-[13px] leading-tight small:hidden">
              <Portrait character={mine} className="mb-1 h-13 w-12 text-2xl" />
              <span className="sr-only">{t("game.yourCharacter")}: </span>
              <span className="max-w-full wrap-anywhere">{mine.name}</span>
            </p>
          )}
          {isSmall && (
            <Button
              look="outline"
              className="flex-none"
              data-next={["waitAnswer", "waitBetter", "rivalThinks", "rivalLowers"].includes(step) || undefined}
              onClick={closeChat}
            >
              {t("game.closeChat")}
            </Button>
          )}
        </div>

        <div className="mx-5 flex flex-none flex-wrap items-center gap-x-4 border-b border-line py-1 text-[15px] small:mx-4 tight:hidden">
          {isSmall && mine && (
            <p className="min-w-0 leading-tight wrap-anywhere">
              {t("game.yourCharacter")}: <b className="font-semibold">{mine.name}</b>
            </p>
          )}
          <Counts view={view} className="flex gap-4 small:hidden" />
          <div className="ml-auto flex gap-4">
            {view.own.canSurrender && (
              <Button look="quiet" onClick={() => setDialog({ type: "surrender" })}>
                {t("game.surrender")}
              </Button>
            )}
            <Button look="quiet" onClick={() => setDialog({ type: "leave" })}>
              {t("game.leave")}
            </Button>
          </div>
        </div>

        <MessageList messages={messages} isTyping={rivalTyping} />

        <div className="flex-none px-5 pt-1 pb-4 small:px-4 small:pb-[max(10px,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-[680px] flex-wrap justify-end gap-2 pt-1 pb-2.5 text-[15px] empty:hidden land:pb-1.5 tight:hidden">
            {options()}
          </div>
          <Composer
            step={step}
            draft={writing ? drafts[writing] : ""}
            error={error && t(error)}
            onDraft={(text) => {
              if (!writing) return;
              setDrafts({ ...drafts, [writing]: text });
              setError(null);
            }}
            onSend={sendDraft}
          />
        </div>
      </section>

      {dialog?.type === "guess" && (
        <GuessDialog
          options={dialog.ids.flatMap((id) => characters.find((character) => character.id === id) ?? [])}
          downIds={new Set(view.own.cards.filter(({ down }) => down).map(({ character }) => character))}
          fromQuestion={dialog.fromQuestion}
          onGuess={guess}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === "leave" && (
        <Dialog
          title={t("leave.title")}
          onClose={() => setDialog(null)}
          actions={
            <>
              <Button look="primary" onClick={() => setDialog(null)}>
                {t("leave.stay")}
              </Button>
              <Button look="outline" onClick={session.leave}>
                {t("leave.confirm")}
              </Button>
            </>
          }
        >
          <p>{t("leave.text", { hours: RESUME_HOURS })}</p>
        </Dialog>
      )}
      {dialog?.type === "surrender" && (
        <Dialog
          title={t("surrender.title")}
          onClose={() => setDialog(null)}
          actions={
            <>
              <Button look="primary" onClick={() => setDialog(null)}>
                {t("leave.stay")}
              </Button>
              <Button look="outline" onClick={() => send({ type: "surrender" })}>
                {t("surrender.confirm")}
              </Button>
            </>
          }
        >
          <p>{t("surrender.text")}</p>
        </Dialog>
      )}
    </main>
  );
}

function Counts({ view, className }: { view: GameView; className: string }) {
  const { t } = useTranslation();
  return (
    <p className={className}>
      {(
        [
          ["game.you", view.own.upCount],
          ["game.rival", view.other.upCount],
        ] as const
      ).map(([who, count]) => (
        <span key={who} className="block whitespace-nowrap">
          {t(who)}: <b className="font-semibold tabular-nums">{count}</b> {t("game.cardsUp")}
        </span>
      ))}
    </p>
  );
}
