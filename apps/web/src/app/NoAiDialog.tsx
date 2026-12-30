import { useTranslation } from "react-i18next";
import type { NoAi } from "../session";
import { once } from "./stepActions";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";

interface Props {
  reason: NoAi;
  onPlaySimple: () => void;
  onClose: () => void;
}

/** A new game can't have the AI now, but the simple rival always plays. */
export function NoAiDialog({ reason, onPlaySimple, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t("noAi.title")}
      onClose={onClose}
      actions={
        <>
          <Button look="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button look="primary" onClick={once(onPlaySimple)}>
            {t("home.playSimple")}
          </Button>
        </>
      }
    >
      <p>{t(`noAi.${reason}`)}</p>
    </Dialog>
  );
}
