import { useTranslation } from "react-i18next";
import { RESUME_HOURS } from "@whox-that/core/game";
import { OPENAI_DAYS, REPORT_DAYS } from "./numbers";
import { PageLink } from "./PageLink";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";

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
        {t("writing.ai", { days: OPENAI_DAYS })} {t("writing.code")} {t("writing.simple")}
      </p>
      <p>{t("writing.chat", { hours: RESUME_HOURS })}</p>
      <p>{t("writing.reports", { days: REPORT_DAYS })}</p>
      <p>{t("writing.friend")}</p>
      <p>
        <PageLink page="privacy" isNewTab />
      </p>
    </Dialog>
  );
}
