import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ADULT_AGE } from "./numbers";
import { PageLink } from "./PageLink";
import { once } from "./stepActions";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { WritingDialog } from "./WritingDialog";

interface Props {
  onGoOn: () => void;
  onPlaySimple: () => void;
  onClose: () => void;
}

/** Before the first game against the AI: who receives what the person writes. It asks for no age and no consent. */
export function AboutAiDialog({ onGoOn, onPlaySimple, onClose }: Props) {
  const { t } = useTranslation();
  const [isReading, setReading] = useState(false);
  return (
    <>
      <Dialog
        title={t("aboutAi.title")}
        onClose={onClose}
        actions={
          <>
            <Button look="outline" onClick={onClose}>
              {t("action.cancel")}
            </Button>
            <Button look="outline" onClick={once(onPlaySimple)}>
              {t("home.playSimple")}
            </Button>
            <Button look="primary" onClick={once(onGoOn)}>
              {t("aboutAi.goOn")}
            </Button>
          </>
        }
      >
        <p>{t("aboutAi.who")}</p>
        <p>{t("aboutAi.private")}</p>
        <p>{t("aboutAi.parents", { age: ADULT_AGE })}</p>
        <div className="flex flex-wrap items-center gap-x-4">
          <Button look="quiet" data-more className="-ml-1 text-left" onClick={() => setReading(true)}>
            {t("writing.title")}
          </Button>
          <PageLink page="parents" isNewTab />
        </div>
      </Dialog>
      {isReading && <WritingDialog onClose={() => setReading(false)} />}
    </>
  );
}
