import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { RivalAnswer } from "./answers";
import { type ErrorKey, refusalKey } from "./refusals";
import { once } from "./stepActions";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { SendButton } from "./ui/SendButton";
import type { Reports } from "./useReports";

interface Props {
  answer: RivalAnswer;
  /** Nothing can be sent now. */
  isBlocked: boolean;
  isLost: boolean;
  onReport: Reports["report"];
  onClose: () => void;
}

/** Asks before it reports an answer of the AI, and then says thank you. */
export function ReportDialog({ answer, isBlocked, isLost, onReport, onClose }: Props) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<"asking" | "sending" | "sent">("asking");
  const [error, setError] = useState<ErrorKey | "report.tooLate" | null>(null);
  const isSent = status === "sent";
  const send = async () => {
    setStatus("sending");
    setError(null);
    const reply = await onReport(answer.messageId);
    setStatus(reply.ok ? "sent" : "asking");
    if (!reply.ok) setError(reply.error.code === "game_not_found" ? "report.tooLate" : refusalKey(reply.error));
  };

  return (
    <Dialog
      title={t(isSent ? "report.thanks" : "report.title")}
      isLost={isLost}
      onClose={onClose}
      actions={
        <>
          {!isSent && (
            <Button look="outline" onClick={onClose}>
              {t("action.cancel")}
            </Button>
          )}
          {/* The same button for both, so it keeps the focus. */}
          <SendButton
            look="primary"
            isBlocked={!isSent && (isBlocked || status === "sending")}
            onClick={once(isSent ? onClose : () => void send())}
          >
            {t(isSent ? "action.close" : "report.button")}
          </SendButton>
        </>
      }
    >
      <div aria-live="polite" className="grid gap-3">
        <p>{t(isSent ? "report.sent" : "report.text")}</p>
        {!isSent && (
          <blockquote className="border-l-4 border-line pl-3 wrap-anywhere">
            <p className="text-muted">{answer.question}</p>
            <p>{answer.answer}</p>
          </blockquote>
        )}
      </div>
      <p role="alert" className="text-error empty:hidden">
        {error && t(error)}
      </p>
    </Dialog>
  );
}
