import { useState } from "react";
import type { FriendReason } from "../session";
import { useGameTexts } from "./friend";
import { Button } from "./ui/Button";
import { Choices } from "./ui/Choices";
import { Dialog } from "./ui/Dialog";
import { SendButton } from "./ui/SendButton";

interface Props {
  /** The game goes on, so the report also ends it. */
  isLeaving: boolean;
  /** On a call, nobody writes anything that we could read. */
  isCall: boolean;
  /** Already chosen. */
  reason?: FriendReason | null;
  isBlocked: boolean;
  isLost: boolean;
  onReport: (reason: FriendReason | null) => void;
  onClose: () => void;
}

/** Asks before it reports the friend. The reason is optional. */
export function ReportFriendDialog(props: Props) {
  const { isLeaving, isCall, reason: firstReason = null, isBlocked, isLost, onReport, onClose } = props;
  const t = useGameTexts();
  const [reason, setReason] = useState(firstReason);
  return (
    <Dialog
      title={t(isLeaving ? "reportFriend.leaveTitle" : "reportFriend.title")}
      isLost={isLost}
      onClose={onClose}
      actions={
        <>
          <Button look="primary" onClick={onClose}>
            {t(isLeaving ? "leave.stay" : "action.cancel")}
          </Button>
          <SendButton look="outline" isBlocked={isBlocked} onClick={() => onReport(reason)}>
            {t(isLeaving ? "reportFriend.leave" : "reportFriend.confirm")}
          </SendButton>
        </>
      }
    >
      <p>
        {isLeaving && t("reportFriend.ends")} {t(isCall ? "reportFriend.call" : "reportFriend.text")}
      </p>
      <Choices<FriendReason | null>
        label={t("reportFriend.reason")}
        options={[
          { value: "offensive", text: t("reportFriend.offensive") },
          { value: "unfair", text: t("reportFriend.unfair") },
          { value: null, text: t("reportFriend.noReason") },
        ]}
        value={reason}
        onChange={setReason}
      />
    </Dialog>
  );
}
