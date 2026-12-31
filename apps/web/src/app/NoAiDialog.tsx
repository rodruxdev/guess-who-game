import { useTranslation } from "react-i18next";
import type { NoAi } from "../session";
import { once } from "./stepActions";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";

interface Props {
  reason: NoAi;
  isAccount: boolean;
  /** Null if the person can't sign in, or already has an account. */
  onSignIn: (() => void) | null;
  onPlaySimple: () => void;
  onClose: () => void;
}

/** A new game can't have the AI now, but the simple rival always plays. */
export function NoAiDialog({ reason, isAccount, onSignIn, onPlaySimple, onClose }: Props) {
  const { t } = useTranslation();
  // The other reasons are the same for everybody.
  const hasUsedThem = reason === "no_ai_games_left";
  const text = hasUsedThem && onSignIn ? "signIn" : hasUsedThem && isAccount ? "tomorrow" : reason;
  return (
    <Dialog
      title={t("noAi.title")}
      onClose={onClose}
      actions={
        <>
          <Button look="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          {hasUsedThem && onSignIn && (
            <Button look="outline" onClick={onSignIn}>
              {t("home.signIn")}
            </Button>
          )}
          <Button look="primary" onClick={once(onPlaySimple)}>
            {t("home.playSimple")}
          </Button>
        </>
      }
    >
      <p>{t(`noAi.${text}`)}</p>
    </Dialog>
  );
}
