import { useTranslation } from "react-i18next";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";

/** What the person has now, and would lose with something else. */
export type Losing = "game" | "room";

interface Props {
  losing: Losing;
  onConfirm: () => void;
  onClose: () => void;
}

/** Before something new takes the place of an unfinished game or of a room. */
export function ReplaceDialog({ losing, onConfirm, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t("replace.title")}
      onClose={onClose}
      actions={
        <>
          <Button look="primary" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button look="outline" onClick={onConfirm}>
            {t(losing === "room" ? "action.goOn" : "replace.confirm")}
          </Button>
        </>
      }
    >
      <p>{t(losing === "room" ? "replace.room" : "replace.text")}</p>
    </Dialog>
  );
}
