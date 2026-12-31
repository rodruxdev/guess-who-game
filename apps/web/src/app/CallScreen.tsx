import { useState } from "react";
import type { PlayerAction } from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";
import type { FriendReason, SendReply } from "../session";
import { AwayNotice } from "./AwayNotice";
import { MessageList } from "./chat/MessageList";
import { linesOf, messageText } from "./chat/messageText";
import { useGameTexts, useLanguage } from "./friend";
import { SurrenderDialog } from "./GameDialogs";
import { CallHeader, GameMenu } from "./GameHeader";
import { GuessDialog } from "./GuessDialog";
import { MovedCards } from "./MovedCards";
import type { ErrorKey } from "./refusals";
import { ReportFriendDialog } from "./ReportFriendDialog";
import type { FriendNews } from "./shown";
import { isAway } from "./step";
import { Button } from "./ui/Button";
import { useGameFocus } from "./useGameFocus";

interface Props {
  game: GameMessage;
  news: readonly FriendNews[];
  isSmall: boolean;
  /** Nothing can be sent now. */
  isBlocked: boolean;
  /** Because there is no connection. */
  isLost: boolean;
  /** Why the last action was refused. */
  error: ErrorKey | null;
  onAct: (action: PlayerAction) => Promise<SendReply>;
  onLeaveAndReport: (reason: FriendReason | null) => void;
  onForgetError: () => void;
}

/** A game between friends who talk on a call: the guesses and two buttons, without turns or anything to write. */
export function CallScreen(props: Props) {
  const { game, news, isSmall, isBlocked, isLost, error, onAct, onLeaveAndReport, onForgetError } = props;
  const t = useGameTexts();
  const language = useLanguage();
  const { view, characters, messages } = game;
  const [dialog, setDialog] = useState<"guess" | "surrender" | "report" | null>(null);
  const closeDialog = () => setDialog(null);
  const { chat: panel } = useGameFocus({
    step: "calling",
    isSmall,
    isChatShown: true,
    isDialogOpen: dialog !== null,
    isAway: isAway(view),
  });
  const send = (action: PlayerAction) => {
    closeDialog();
    void onAct(action);
  };
  const mine = characters.find(({ id }) => id === view.own.secret);
  const latest = linesOf(news).at(-1)?.line;
  const shared = { isBlocked, isLost, onClose: closeDialog };

  return (
    <main className="contents">
      <h1 tabIndex={-1} className="sr-only">
        {t("game.title.person")}
      </h1>
      <MovedCards down={view.other.down} />
      {/* For the eyes, AwayNotice is enough. */}
      <p aria-live="polite" className="sr-only">
        {latest && <span key={latest.id}>{messageText(t, language, latest)}</span>}
      </p>

      <section ref={panel} aria-label={t("call.guesses")} className="flex min-h-0 min-w-0 flex-col bg-paper">
        <CallHeader mine={mine} />
        <GameMenu
          view={view}
          rivalType="person"
          mine={mine}
          isSmall={isSmall}
          onSurrender={() => setDialog("surrender")}
          onLeave={null}
          onReport={() => setDialog("report")}
        />
        <AwayNotice view={view} isBlocked={isBlocked} onClaim={() => send({ type: "claimWin" })} />
        {/* On a portrait phone it always has the same height. If not, each guess would move the cards under a thumb. */}
        <div className="flex min-h-0 flex-1 flex-col small:h-20 small:flex-none land:h-auto land:flex-1">
          <MessageList
            label={t("call.guesses")}
            intro={isSmall ? t("call.help") : messages.length === 0 ? t("call.noGuesses") : null}
            messages={messages}
            isTyping={false}
          />
        </div>
        <div className="grid flex-none gap-2 px-5 pt-1 pb-4 small:px-4 small:pb-[max(10px,env(safe-area-inset-bottom))]">
          <p role="alert" className="text-[15px] text-error empty:hidden">
            {error && t(error)}
          </p>
          <Button
            look="primary"
            className="min-h-12"
            data-next
            onClick={() => {
              onForgetError();
              setDialog("guess");
            }}
          >
            {t("action.guess")}
          </Button>
        </div>
      </section>

      {dialog === "guess" && (
        <GuessDialog
          {...shared}
          options={characters}
          view={view}
          fromQuestion={false}
          onGuess={(character) => send({ type: "guess", character })}
        />
      )}
      {dialog === "surrender" && <SurrenderDialog {...shared} onConfirm={() => send({ type: "surrender" })} />}
      {dialog === "report" && (
        <ReportFriendDialog
          {...shared}
          isLeaving
          isCall
          onReport={(reason) => {
            closeDialog();
            onLeaveAndReport(reason);
          }}
        />
      )}
    </main>
  );
}
