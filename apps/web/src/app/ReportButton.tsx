import { useTranslation } from "react-i18next";
import type { RivalAnswer } from "./answers";
import { useGameTexts } from "./friend";
import { NOTICE_ID } from "./ui/SendButton";

interface Props {
  isReported: boolean;
  onClick: () => void;
}

interface SmallButtonProps extends Props {
  text: string;
  /** For a screen reader, if the text isn't enough. */
  name?: string;
  isBlocked?: boolean;
  className: string;
}

/** Small for the eyes, but not for a finger. After the report it only says so, and keeps the focus. */
function SmallButton({ text, name, isReported, isBlocked = false, className, onClick }: SmallButtonProps) {
  const isOff = isReported || isBlocked;
  return (
    <button
      type="button"
      aria-label={name}
      aria-disabled={isOff || undefined}
      aria-describedby={isBlocked ? NOTICE_ID : undefined}
      onClick={isOff ? undefined : onClick}
      className={`min-h-11 min-w-11 text-muted underline underline-offset-4 not-aria-disabled:hover:text-ink aria-disabled:no-underline ${className}`}
    >
      {text}
    </button>
  );
}

/** Next to an answer of the AI. */
export function ReportButton({ answer: { question, answer }, ...props }: Props & { answer: RivalAnswer }) {
  const { t } = useTranslation();
  const { isReported } = props;
  return (
    <SmallButton
      {...props}
      text={t(isReported ? "report.done" : "report.button")}
      name={t(isReported ? "report.doneName" : "report.name", { question, answer })}
      className="flex-none text-[13px]"
    />
  );
}

/** On the final screen. */
export function ReportFriendButton(props: Props & { isBlocked: boolean }) {
  const t = useGameTexts();
  return (
    <span aria-live="polite">
      <SmallButton
        {...props}
        text={t(props.isReported ? "reportFriend.done" : "reportFriend.button")}
        className="text-[15px] wrap-anywhere"
      />
    </span>
  );
}
