import type { ReactNode } from "react";
import type { Character } from "@whox-that/core/characters";
import { type GameView, type PlayerAction, RESUME_HOURS } from "@whox-that/core/game";
import type { FriendReason } from "../session";
import type { RivalAnswer } from "./answers";
import { useGameTexts } from "./friend";
import { GuessDialog } from "./GuessDialog";
import { ReportDialog } from "./ReportDialog";
import { ReportFriendDialog } from "./ReportFriendDialog";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { SendButton } from "./ui/SendButton";
import type { Reports } from "./useReports";

export type OpenDialog =
  | { type: "leave" | "surrender" }
  /** Only for the turn when it was opened. */
  | { type: "guess"; ids: readonly string[]; fromQuestion: boolean; turnNumber: number }
  | { type: "report"; answer: RivalAnswer }
  | { type: "leaveAndReport"; reason: FriendReason | null }
  /** The server refused this action, because its text may be offensive. Only for the step when it was sent. */
  | { type: "warning"; action: PlayerAction; moment: string };

interface Props {
  open: OpenDialog;
  view: GameView;
  characters: readonly Character[];
  /** Nothing can be sent now. */
  isBlocked: boolean;
  isLost: boolean;
  onGuess: (id: string) => void;
  onLeave: () => void;
  onSurrender: () => void;
  onReport: Reports["report"];
  onLeaveAndReport: (reason: FriendReason | null) => void;
  onSendAnyway: (action: PlayerAction) => void;
  onClose: () => void;
}

/** The dialogs of a game, one at a time. */
export function GameDialogs(props: Props) {
  const { open, view, characters, isBlocked, isLost, onGuess, onLeave, onSurrender, onReport } = props;
  const { onLeaveAndReport, onSendAnyway, onClose } = props;
  const t = useGameTexts();
  switch (open.type) {
    case "guess":
      return (
        <GuessDialog
          options={open.ids.flatMap((id) => characters.find((character) => character.id === id) ?? [])}
          view={view}
          fromQuestion={open.fromQuestion}
          isBlocked={isBlocked}
          isLost={isLost}
          onGuess={onGuess}
          onClose={onClose}
        />
      );
    case "leave":
      return (
        <ConfirmDialog title={t("leave.title")} confirm={t("leave.confirm")} onConfirm={onLeave} onClose={onClose}>
          {t("leave.text", { hours: RESUME_HOURS })}
        </ConfirmDialog>
      );
    case "surrender":
      return <SurrenderDialog isBlocked={isBlocked} isLost={isLost} onConfirm={onSurrender} onClose={onClose} />;
    case "report":
      return (
        <ReportDialog answer={open.answer} isBlocked={isBlocked} isLost={isLost} onReport={onReport} onClose={onClose} />
      );
    case "leaveAndReport":
      return (
        <ReportFriendDialog
          isLeaving
          isCall={false}
          reason={open.reason}
          isBlocked={isBlocked}
          isLost={isLost}
          onReport={onLeaveAndReport}
          onClose={onClose}
        />
      );
    case "warning":
      return (
        <ConfirmDialog
          title={t("warning.title")}
          stay={t("warning.change")}
          confirm={t("warning.send")}
          isBlocked={isBlocked}
          isLost={isLost}
          onConfirm={() => onSendAnyway(open.action)}
          onClose={onClose}
        >
          {t("warning.text")}
        </ConfirmDialog>
      );
  }
}

interface ConfirmDialogProps {
  title: string;
  confirm: string;
  /** The safe choice. Without it, going on with the game. */
  stay?: string;
  /** Only if it sends something. */
  isBlocked?: boolean;
  isLost?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}

export function SurrenderDialog(props: Pick<ConfirmDialogProps, "isBlocked" | "isLost" | "onConfirm" | "onClose">) {
  const t = useGameTexts();
  return (
    <ConfirmDialog {...props} title={t("surrender.title")} confirm={t("surrender.confirm")}>
      {t("surrender.text")}
    </ConfirmDialog>
  );
}

/** The safe choice is the main one. */
function ConfirmDialog(props: ConfirmDialogProps) {
  const { title, confirm, stay, isBlocked = false, isLost, onConfirm, onClose, children } = props;
  const t = useGameTexts();
  return (
    <Dialog
      title={title}
      isLost={isLost}
      onClose={onClose}
      actions={
        <>
          <Button look="primary" onClick={onClose}>
            {stay ?? t("leave.stay")}
          </Button>
          <SendButton look="outline" isBlocked={isBlocked} onClick={onConfirm}>
            {confirm}
          </SendButton>
        </>
      }
    >
      <p>{children}</p>
    </Dialog>
  );
}
