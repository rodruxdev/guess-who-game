import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { RoomMessage } from "@whox-that/core/protocol";
import type { Nickname } from "@whox-that/core/shared";
import type { ClosedReason, FriendReason } from "../session";
import { CopyLink } from "./CopyLink";
import { nameText, useLanguage } from "./friend";
import { ReportFriendButton } from "./ReportButton";
import { ReportFriendDialog } from "./ReportFriendDialog";
import type { FriendNews } from "./shown";
import { useSecondsLeft } from "./timeLeft";
import { SendButton } from "./ui/SendButton";

/** Why there won't be another game in this room. */
const CLOSED = {
  room_closed: "roomClosed.title",
  room_not_found: "roomClosed.title",
  opened_elsewhere: "otherPlace.title",
  new_version: "newVersion.title",
  lost: "gameLost.title",
  game_not_found: "gameLost.title",
} as const satisfies Record<ClosedReason, string>;

interface Props {
  room: RoomMessage;
  /** The game that has ended. */
  gameId: string;
  /** Who played it, also after they leave. */
  friend: Nickname | null;
  news: FriendNews | undefined;
  closed: ClosedReason | null;
  /** Nothing can be sent now. */
  isBlocked: boolean;
  isLost: boolean;
  /** The friend of this game. */
  isReported: boolean;
  onReport: (reason: FriendReason | null) => void;
  onRematch: () => void;
  onGoOn: () => void;
}

/** On the final screen of a game with a friend: what the friend wants, how to go on, and the report. */
export function Rematch(props: Props) {
  const { room, gameId, friend, news, closed, isBlocked, isLost, isReported, onReport, onRematch, onGoOn } = props;
  const { t } = useTranslation();
  const language = useLanguage();
  const text = useRef<HTMLParagraphElement>(null);
  const { code, rival, player, closesAt } = room;
  const hasNext = room.gameId !== null && room.gameId !== gameId;
  /** The server only has the last game of the room. */
  const canReport = closed === null && room.gameId === gameId && !isReported;
  const [isAsking, setAsking] = useState(false);
  const nameOf = (name: Nickname | null) => ({ friend: nameText(t, language, name) });

  function situation(): string[] {
    if (closed) return [t(CLOSED[closed])];
    if (!rival) return [t("friend.left", nameOf(news?.what === "left" ? news.name : friend))];
    const names = nameOf(rival.name);
    if (hasNext) return [t("friend.joined", names)];
    return [
      ...(!rival.connected ? [t("friend.away", names)] : news?.what === "back" ? [t("friend.back", names)] : []),
      ...(rival.wantsRematch ? [t("end.wantsAgain", names)] : player.wantsRematch ? [t("end.waiting", names)] : []),
    ];
  }

  useEffect(() => {
    // "Play again" is gone, and the focus with it.
    if (player.wantsRematch && document.activeElement === document.body) text.current?.focus();
  }, [player.wantsRematch]);

  const send = (label: string, onClick: () => void, isWaiting: boolean) => (
    <SendButton look="primary" isBlocked={isWaiting} className="min-h-12 flex-1 text-lg small:max-w-80" onClick={onClick}>
      {label}
    </SendButton>
  );
  return (
    <>
      <div className="basis-full wrap-anywhere small:text-center">
        <p ref={text} role="status" tabIndex={-1} className="text-lg font-semibold empty:hidden">
          {situation().join(" ")}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-4 small:justify-center">
          {closed === null && !hasNext && closesAt !== null && <ClosesIn until={closesAt} />}
          {(canReport || isReported) && (
            <ReportFriendButton isReported={isReported} isBlocked={isBlocked} onClick={() => setAsking(true)} />
          )}
        </div>
      </div>
      {isAsking && canReport && (
        <ReportFriendDialog
          isLeaving={false}
          isCall={room.settings.callMode}
          isBlocked={isBlocked}
          isLost={isLost}
          onReport={(reason) => {
            setAsking(false);
            onReport(reason);
          }}
          onClose={() => setAsking(false)}
        />
      )}
      {closed !== null ? null : hasNext ? (
        send(t("action.goOn"), onGoOn, false)
      ) : !rival ? (
        <CopyLink code={code} look="primary" />
      ) : (
        !player.wantsRematch && send(t("action.playAgain"), onRematch, isBlocked)
      )}
    </>
  );
}

function ClosesIn({ until }: { until: number }) {
  const { t } = useTranslation();
  const seconds = useSecondsLeft(until);
  return !!seconds && <p className="text-[15px] text-muted">{t("end.closesIn", { count: Math.ceil(seconds / 60) })}</p>;
}
