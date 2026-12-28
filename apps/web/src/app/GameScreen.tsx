import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { GameView, PlayerAction, RejectionCode } from "@whox-that/core/game";
import type { GameSession, SessionSnapshot } from "../session";
import { Composer } from "./chat/Composer";
import { MessageList } from "./chat/MessageList";
import { messageText } from "./chat/messageText";
import { GameDialogs, type OpenDialog } from "./GameDialogs";
import { BoardHeader, ChatHeader, GameMenu } from "./GameHeader";
import { useBackToClose, useEscape, useVisibleArea } from "./hooks";
import { stepOf, writingAt } from "./step";
import { actionsOf } from "./stepActions";
import { BoardButtons, ChatButtons } from "./StepButtons";
import { useGameFocus } from "./useGameFocus";

interface Props {
  session: GameSession;
  snapshot: SessionSnapshot;
  view: GameView;
  isSmall: boolean;
  isChatOpen: boolean;
  onChatOpen: (isOpen: boolean) => void;
}

type ErrorKey = "error.namesOwn" | "error.guessNeeded" | "error.tooLong" | "error.refused";

/** What the player can fix in the text. Anything else is "error.refused". */
const ERRORS: Partial<Record<RejectionCode, ErrorKey>> = {
  names_secret: "error.namesOwn",
  guess_needs_confirmation: "error.guessNeeded",
  message_too_long: "error.tooLong",
};

/** Connects the session with the screen. On a small one, the chat opens over the board. */
export function GameScreen({ session, snapshot, view, isSmall, isChatOpen, onChatOpen }: Props) {
  const { t } = useTranslation();
  const { characters, messages, rivalTyping } = snapshot;
  const step = stepOf(view, snapshot.error);
  const writing = writingAt(step);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [drafts, setDrafts] = useState({ question: "", answer: "" });
  const [error, setError] = useState<ErrorKey | null>(null);
  const [seenCount, setSeenCount] = useState(messages.length);
  const isChatShown = !isSmall || isChatOpen;
  const isCovering = isSmall && isChatOpen;

  const closeChat = () => {
    setSeenCount(messages.length);
    onChatOpen(false);
  };
  const closeDialog = () => setDialog(null);
  const { chat, boardButtons } = useGameFocus({ step, isSmall, isChatShown, isDialogOpen: dialog !== null });
  useBackToClose(isCovering, closeChat);
  useEscape(isCovering && !dialog, closeChat);
  useVisibleArea(chat, isCovering);

  const act = (action: PlayerAction): boolean => {
    const result = session.act(action);
    if (!result.ok) {
      const { code, characters: named } = result.rejection;
      setError(ERRORS[code] ?? "error.refused");
      if (named) setDialog({ type: "guess", ids: named, fromQuestion: true });
      return false;
    }
    setError(null);
    // After accepting, the cards are next. The result of a guess is told in the chat.
    if (isSmall && action.type === "accept") closeChat();
    if (isSmall && action.type === "guess") onChatOpen(true);
    return true;
  };
  const sendDraft = () => {
    if (!writing) return;
    const text = drafts[writing].trim();
    const isSent = act(writing === "question" ? { type: "ask", text } : { type: "answer", text });
    if (isSent) setDrafts({ ...drafts, [writing]: "" });
  };
  const guess = (character: string) => {
    if (dialog?.type === "guess" && dialog.fromQuestion) setDrafts({ ...drafts, question: "" });
    closeDialog();
    act({ type: "guess", character });
  };

  const actions = actionsOf(step, {
    t,
    view,
    characters,
    onAct: act,
    onGuess: (ids) => setDialog({ type: "guess", ids, fromQuestion: false }),
    onRetry: session.retry,
  });
  const mine = characters.find(({ id }) => id === view.own.secret);
  const unread = isChatShown
    ? 0
    : messages.slice(seenCount).filter(({ role }) => role === "rival").length;
  const news = messages.filter(({ role }) => role !== "player").at(-1);

  return (
    <main className="contents">
      <h1 tabIndex={-1} className="sr-only">
        {t("game.title")}
      </h1>

      {isSmall && (
        <>
          <BoardHeader view={view} step={step} isCovered={isCovering} />
          <BoardButtons
            ref={boardButtons}
            step={step}
            actions={actions}
            unread={unread}
            isCovered={isCovering}
            onOpenChat={() => onChatOpen(true)}
          />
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
        <ChatHeader
          view={view}
          step={step}
          mine={mine}
          isShown={isChatShown}
          onClose={isSmall ? closeChat : null}
        />
        <GameMenu
          view={view}
          mine={mine}
          isSmall={isSmall}
          onSurrender={() => setDialog({ type: "surrender" })}
          onLeave={() => setDialog({ type: "leave" })}
        />
        <MessageList messages={messages} isTyping={rivalTyping} />
        <div className="flex-none px-5 pt-1 pb-4 small:px-4 small:pb-[max(10px,env(safe-area-inset-bottom))]">
          <ChatButtons step={step} view={view} actions={actions} onToBoard={isSmall ? closeChat : null} />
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

      {dialog && (
        <GameDialogs
          open={dialog}
          view={view}
          characters={characters}
          onGuess={guess}
          onLeave={session.leave}
          onSurrender={() => act({ type: "surrender" })}
          onClose={closeDialog}
        />
      )}
    </main>
  );
}
