import { useTranslation } from "react-i18next";
import { RESUME_HOURS } from "@whox-that/core/game";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";

/** For how long OpenAI can keep a text. docs/architecture.md, "AI rival", explains why. */
const OPENAI_DAYS = 30;
/** The same as REPORT_MS of the server, in apps/server/src/records/recorder.ts. */
const REPORT_DAYS = 30;

/** What happens with what the person writes. It must only say what is true: docs/architecture.md, "What lasts". */
export function WritingDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t("writing.title")}
      onClose={onClose}
      actions={
        <Button look="primary" onClick={onClose}>
          {t("action.close")}
        </Button>
      }
    >
      <p>
        {t("writing.ai", { days: OPENAI_DAYS })} {t("writing.simple")}
      </p>
      <p>{t("writing.chat", { hours: RESUME_HOURS })}</p>
      <p>{t("writing.reports", { days: REPORT_DAYS })}</p>
      <p>{t("writing.friend", { days: OPENAI_DAYS, reportDays: REPORT_DAYS })}</p>
    </Dialog>
  );
}
