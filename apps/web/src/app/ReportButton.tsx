import { useTranslation } from "react-i18next";
import type { RivalAnswer } from "./answers";

interface Props {
  answer: RivalAnswer;
  isReported: boolean;
  onClick: () => void;
}

/** Small for the eyes, but not for a finger. After the report it only says so, and keeps the focus. */
export function ReportButton({ answer: { question, answer }, isReported, onClick }: Props) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-label={t(isReported ? "report.doneName" : "report.name", { question, answer })}
      aria-disabled={isReported || undefined}
      onClick={isReported ? undefined : onClick}
      className="min-h-11 min-w-11 flex-none text-[13px] text-muted underline underline-offset-4 not-aria-disabled:hover:text-ink aria-disabled:no-underline"
    >
      {t(isReported ? "report.done" : "report.button")}
    </button>
  );
}
