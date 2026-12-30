import { useId } from "react";
import type { RoomMessage } from "@whox-that/core/protocol";
import { useGameTexts } from "./friend";
import type { FriendNews } from "./shown";
import { clockText, useSecondsLeft } from "./timeLeft";
import { SendButton } from "./ui/SendButton";

interface Props {
  room: RoomMessage & { rival: NonNullable<RoomMessage["rival"]> };
  news: FriendNews | undefined;
  hasChosen: boolean;
  /** Nothing can be sent now. */
  isBlocked: boolean;
  onStart: () => void;
}

/** What the friend is doing before the game, and the button of who runs the room. */
export function StartGame({ room: { rival, admin, adminChangeAt }, news, hasChosen, isBlocked, onStart }: Props) {
  const t = useGameTexts();
  const statusId = useId();
  const canStart = hasChosen && rival.hasChosen && admin === "player";
  const situation = !rival.connected
    ? // Who has just joined connects in a moment.
      news?.what === "joined"
      ? "choose.rivalComes"
      : "choose.rivalAway"
    : !hasChosen
      ? null
      : !rival.hasChosen
        ? "choose.rivalChooses"
        : canStart
          ? "choose.ready"
          : "choose.rivalStarts";
  // Once the person has chosen, it is old news.
  const isNew = news?.what === "back" || (news?.what === "joined" && !hasChosen);
  return (
    <div className="grid gap-3 wrap-anywhere land:gap-1.5">
      <p id={statusId} role="status" className="text-lg font-semibold empty:hidden small:text-base">
        {[isNew ? t(`friend.${news.what}`) : "", situation ? t(situation) : ""].filter(Boolean).join(" ")}
      </p>
      {admin === "rival" && adminChangeAt !== null && <AdminCountdown until={adminChangeAt} />}
      {canStart && (
        <SendButton
          look="primary"
          isBlocked={isBlocked}
          disabled={!rival.connected}
          aria-describedby={rival.connected ? undefined : statusId}
          className="min-h-12 text-lg small:text-base"
          onClick={onStart}
        >
          {t("choose.start")}
        </SendButton>
      )}
    </div>
  );
}

function AdminCountdown({ until }: { until: number }) {
  const t = useGameTexts();
  const seconds = useSecondsLeft(until);
  return seconds !== null && <p>{t("choose.willStart", { time: clockText(seconds) })}</p>;
}
