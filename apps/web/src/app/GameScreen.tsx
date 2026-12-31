import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PlayerAction } from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";
import { questionText, type Topic } from "@whox-that/core/shared";
import type { FriendReason, SendReply } from "../session";
import { answersToReport } from "./answers";
import { AwayNotice } from "./AwayNotice";
import { Composer } from "./chat/Composer";
import { MessageList } from "./chat/MessageList";
import { type ChatLine, linesOf, messageText, TOOK_OVER } from "./chat/messageText";
import { QuestionPicker } from "./chat/QuestionPicker";
import { useGameTexts, useLanguage } from "./friend";
import { GameDialogs, type OpenDialog } from "./GameDialogs";
import { BoardHeader, ChatHeader, GameMenu } from "./GameHeader";
import { useBackToClose, useEscape, useForSomeTime, useVisibleArea } from "./hooks";
import { MovedCards } from "./MovedCards";
import type { ErrorKey } from "./refusals";
import { ReportButton } from "./ReportButton";
import type { FriendNews } from "./shown";
import { isAway, isChoosingRival, stepOf, writingAt } from "./step";
import { actionsOf } from "./stepActions";
import { SpokenClock } from "./StepClock";
import { BoardButtons, ChatButtons } from "./StepButtons";
import { Notice } from "./ui/Notice";
import { useGameFocus } from "./useGameFocus";
import type { Reports } from "./useReports";

/** How long the line over the board says that a time is over. */
const TIME_OVER_MS = 8_000;

/** The messages, with what only this page noticed in the middle. `after` is how many messages come before it. */
function withLines(messages: GameMessage["messages"], extra: readonly { after: number; line: ChatLine }[]) {
  const all = [
    ...messages.map((line, index) => ({ after: index, line })),
    ...extra.map(({ after, line }) => ({ after: after - 0.5, line })),
  ];
  return all.sort((one, other) => one.after - other.after).map(({ line }) => line);
}

interface Props {
  game: GameMessage;
  /** What the page has noticed in a game with a friend. */
  news: readonly FriendNews[];
  isSmall: boolean;
  isChatOpen: boolean;
  /** Nothing can be sent now. */
  isBlocked: boolean;
  /** Because there is no connection. */
  isLost: boolean;
  /** Why the last action was refused. */
  error: ErrorKey | null;
  reports: Reports;
  onAct: (action: PlayerAction) => Promise<SendReply>;
  onChooseRival: (choice: "simple" | "tryAgain") => Promise<SendReply>;
  onLeaveAndReport: (reason: FriendReason | null) => void;
  /** The turn ended while the person was in a dialog about it. */
  onMovedOn: () => void;
  onForgetError: () => void;
  onChatOpen: (isOpen: boolean) => void;
  onTryAgain: () => void;
  onLeave: () => void;
}

/** The chat and the buttons of a game. On a small screen, the chat opens over the board. */
export function GameScreen(props: Props) {
  const { game, news, isSmall, isChatOpen, isBlocked, isLost, error, reports } = props;
  const { onAct, onChooseRival, onLeaveAndReport, onMovedOn, onForgetError, onChatOpen, onTryAgain, onLeave } = props;
  const { i18n } = useTranslation();
  const t = useGameTexts();
  const language = useLanguage();
  const { view, characters, messages } = game;
  const isFriend = game.rival.type === "person";
  const step = stepOf(game);
  const writing = writingAt(step);
  const [opened, setDialog] = useState<OpenDialog | null>(null);
  const [drafts, setDrafts] = useState({ question: "", answer: "" });
  /** Where the person was in the questions for a friend, also in their next turn. */
  const [topic, setTopic] = useState<Topic>("hairAndEyes");
  const places = useRef<Partial<Record<Topic, number>>>({});
  const [seenCount, setSeenCount] = useState(messages.length);
  const [rivalType, setRivalType] = useState(game.rival.type);
  /** How many messages were there when the simple rival took over from the AI. */
  const [tookOverAt, setTookOverAt] = useState<number | null>(null);
  if (rivalType !== game.rival.type) {
    setRivalType(game.rival.type);
    if (game.rival.type === "simple") setTookOverAt(messages.length);
  }
  /** The turn that it is about is over. The other dialogs are possible at any moment. */
  const isLate = opened?.type === "guess" && opened.turnNumber !== view.turnNumber;
  const late = isLate ? opened : null;
  const dialog = isLate ? null : opened;
  useEffect(() => {
    if (late) onMovedOn();
  }, [late, onMovedOn]);
  /** What only this page noticed. */
  const noticed = [...(tookOverAt === null ? [] : [{ after: tookOverAt, line: TOOK_OVER }]), ...linesOf(news)];
  const [seenNoticed, setSeenNoticed] = useState(noticed.length);
  const lines = withLines(messages, noticed);
  const lastNews = news.at(-1);
  const isTimeOver = lastNews?.what === "late" || lastNews?.what === "youLate";
  const [timeOver, forgetTimeOver] = useForSomeTime(isTimeOver ? lastNews : null, TIME_OVER_MS);
  const isChatShown = !isSmall || isChatOpen;
  const isCovering = isSmall && isChatOpen;

  const closeChat = () => {
    setSeenCount(messages.length);
    setSeenNoticed(noticed.length);
    onChatOpen(false);
  };
  const closeDialog = () => setDialog(null);
  const openGuess = (ids: readonly string[], fromQuestion: boolean) =>
    setDialog({ type: "guess", ids, fromQuestion, turnNumber: view.turnNumber });
  const { chat, boardButtons } = useGameFocus({
    step,
    isSmall,
    isChatShown,
    isDialogOpen: dialog !== null,
    isAway: isAway(view),
  });
  useBackToClose(isCovering, closeChat);
  useEscape(isCovering && !dialog, closeChat);
  useVisibleArea(chat, isCovering);

  /** Only what was sent. The person may have gone on writing. */
  const forgetDraft = (kind: "question" | "answer", sent: string) =>
    setDrafts((now) => (now[kind].trim() === sent ? { ...now, [kind]: "" } : now));
  /** Whether the server has accepted it. */
  const act = async (action: PlayerAction): Promise<boolean> => {
    forgetTimeOver();
    const reply = await onAct(action);
    if (!reply.ok) {
      const { error } = reply;
      const named = error.code === "rejected" && error.rejection.characters;
      if (named) openGuess(named, true);
      return false;
    }
    if (action.type === "ask") forgetDraft("question", action.text);
    if (action.type === "answer") forgetDraft("answer", action.text);
    // After accepting, the cards are next. The result of a guess is told in the chat.
    if (isSmall && action.type === "accept") closeChat();
    if (isSmall && action.type === "guess") onChatOpen(true);
    return true;
  };
  const sendDraft = () => {
    if (!writing) return;
    const text = drafts[writing].trim();
    void act({ type: writing === "question" ? "ask" : "answer", text });
  };
  const guess = async (character: string) => {
    const isInstead = dialog?.type === "guess" && dialog.fromQuestion;
    closeDialog();
    if ((await act({ type: "guess", character })) && isInstead) forgetDraft("question", drafts.question.trim());
  };

  const chooseRival = async (choice: "simple" | "tryAgain") => {
    // The chat says it.
    if ((await onChooseRival(choice)).ok && isSmall && choice === "simple") onChatOpen(true);
  };

  const actions = actionsOf(step, {
    t,
    tChat: i18n.getFixedT(game.language ?? language),
    view,
    characters,
    onAct: (action) => void act(action),
    onGuess: (ids) => openGuess(ids, false),
    onTryAgain,
    onChooseRival: (choice) => void chooseRival(choice),
  });
  const lastEntry = view.history.at(-1);
  const toAnswer = step === "answer" && lastEntry?.type === "ready" ? lastEntry.question : null;
  const isPicking = isFriend && writing === "question";
  const answers = answersToReport(game);
  const reportButtonFor = (messageId: string) => {
    const answer = answers.find((one) => one.messageId === messageId);
    return (
      answer && (
        <ReportButton
          answer={answer}
          isReported={reports.isReported(messageId)}
          onClick={() => setDialog({ type: "report", answer })}
        />
      )
    );
  };
  const mine = characters.find(({ id }) => id === view.own.secret);
  const unread = isChatShown
    ? 0
    : messages.slice(seenCount).filter(({ role }) => role === "rival").length;
  /** For a screen reader while the chat is closed. Both can arrive together: a time that is over, and the next turn. */
  const latest = [noticed.slice(seenNoticed).at(-1)?.line, messages.filter(({ role }) => role !== "player").at(-1)];
  const away = <AwayNotice view={view} isBlocked={isBlocked} onClaim={() => void act({ type: "claimWin" })} />;

  return (
    <main className="contents">
      <h1 tabIndex={-1} className="sr-only">
        {t(`game.title.${game.rival.type}`)}
      </h1>
      {isFriend && <MovedCards down={view.other.down} />}
      <SpokenClock view={view} />

      {isSmall && (
        <>
          <div className={`row-start-1 min-w-0 ${isChoosingRival(step) ? "land:col-span-2" : ""}`}>
            <BoardHeader
              view={view}
              step={step}
              timeOver={timeOver && noticed.length > seenNoticed ? t(`friend.${timeOver.what}`) : null}
              isCovered={isCovering}
            />
            {!isChatOpen && away}
          </div>
          <BoardButtons
            ref={boardButtons}
            step={step}
            actions={actions}
            isBlocked={isBlocked}
            unread={unread}
            isCovered={isCovering}
            onOpenChat={() => onChatOpen(true)}
          />
          <p aria-live="polite" className="sr-only">
            {!isChatOpen &&
              latest.map(
                (line) =>
                  line && (
                    <span key={line.id}>
                      {messageText(t, language, line)}{" "}
                    </span>
                  ),
              )}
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
          rivalType={game.rival.type}
          mine={mine}
          isSmall={isSmall}
          onSurrender={() => setDialog({ type: "surrender" })}
          onLeave={isFriend ? null : () => setDialog({ type: "leave" })}
          onReport={isFriend ? () => setDialog({ type: "leaveAndReport" }) : null}
        />
        {isChatShown && away}
        {isLost && isSmall && <Notice text="connection.lost" className="mx-4 mt-2" />}
        {/* With the questions under it, there is always room for the last message. */}
        <div className={`flex flex-1 flex-col ${isPicking ? "min-h-15" : "min-h-0"}`}>
          <MessageList
            label={t("game.chat")}
            intro={t("game.intro")}
            messages={lines}
            isTyping={game.rivalTyping}
            noteFor={reportButtonFor}
          />
        </div>
        <div
          className={`px-5 pt-1 pb-4 small:px-4 small:pb-[max(10px,env(safe-area-inset-bottom))] ${
            // On a phone on its side, the topics share their line with the other buttons.
            isPicking ? "flex min-h-0 flex-col land:grid land:grid-cols-[minmax(0,1fr)_auto] land:gap-x-3" : "flex-none"
          }`}
        >
          <ChatButtons
            step={step}
            view={view}
            actions={actions}
            question={toAnswer && questionText(toAnswer, language)}
            isBlocked={isBlocked}
            onToBoard={isSmall ? closeChat : null}
          />
          {isFriend ? (
            <>
              <p role="alert" className="mx-auto mb-1.5 w-full max-w-[680px] text-[15px] text-error empty:hidden land:order-first land:col-span-2">
                {error && t(error)}
              </p>
              {isPicking && (
                <QuestionPicker
                  characters={characters}
                  history={view.history}
                  topic={topic}
                  places={places}
                  isBlocked={isBlocked}
                  onTopic={setTopic}
                  onPlace={(scrollTop) => {
                    places.current[topic] = scrollTop;
                  }}
                  onAsk={(question) => void act({ type: "askReady", question })}
                />
              )}
            </>
          ) : (
            <Composer
              step={step}
              draft={writing ? drafts[writing] : ""}
              error={error}
              isBlocked={isBlocked}
              onDraft={(text) => {
                if (!writing) return;
                setDrafts({ ...drafts, [writing]: text });
                onForgetError();
              }}
              onSend={sendDraft}
            />
          )}
        </div>
      </section>

      {dialog && (
        <GameDialogs
          open={dialog}
          view={view}
          characters={characters}
          isBlocked={isBlocked}
          isLost={isLost}
          onGuess={(character) => void guess(character)}
          onLeave={onLeave}
          onReport={reports.report}
          onSurrender={() => {
            closeDialog();
            void act({ type: "surrender" });
          }}
          onLeaveAndReport={(reason) => {
            closeDialog();
            onLeaveAndReport(reason);
          }}
          onClose={closeDialog}
        />
      )}
    </main>
  );
}
