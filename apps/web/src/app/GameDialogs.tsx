import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Character } from "@whox-that/core/characters";
import { type GameView, RESUME_HOURS } from "@whox-that/core/game";
import { GuessDialog } from "./GuessDialog";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";

export type OpenDialog =
  | { type: "leave" | "surrender" }
  | { type: "guess"; ids: readonly string[]; fromQuestion: boolean };

interface Props {
  open: OpenDialog;
  view: GameView;
  characters: readonly Character[];
  onGuess: (id: string) => void;
  onLeave: () => void;
  onSurrender: () => void;
  onClose: () => void;
}

/** The dialogs of a game, one at a time. */
export function GameDialogs({ open, view, characters, onGuess, onLeave, onSurrender, onClose }: Props) {
  const { t } = useTranslation();
  switch (open.type) {
    case "guess":
      return (
        <GuessDialog
          options={open.ids.flatMap((id) => characters.find((character) => character.id === id) ?? [])}
          downIds={new Set(view.own.cards.filter(({ down }) => down).map(({ character }) => character))}
          fromQuestion={open.fromQuestion}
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
      return (
        <ConfirmDialog
          title={t("surrender.title")}
          confirm={t("surrender.confirm")}
          onConfirm={onSurrender}
          onClose={onClose}
        >
          {t("surrender.text")}
        </ConfirmDialog>
      );
  }
}

interface ConfirmDialogProps {
  title: string;
  confirm: string;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** Going on with the game is the main choice. */
function ConfirmDialog({ title, confirm, onConfirm, onClose, children }: ConfirmDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button look="primary" onClick={onClose}>
            {t("leave.stay")}
          </Button>
          <Button look="outline" onClick={onConfirm}>
            {confirm}
          </Button>
        </>
      }
    >
      <p>{children}</p>
    </Dialog>
  );
}
