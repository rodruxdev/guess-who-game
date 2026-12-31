import { type KeyboardEvent, useId } from "react";
import { useTranslation } from "react-i18next";
import { MAX_MESSAGE_LENGTH } from "@whox-that/core/game";
import { type Step, writingAt } from "../step";
import type { ErrorKey } from "../refusals";
import { ArrowUp } from "../ui/icons";
import { NOTICE_ID } from "../ui/SendButton";

interface Props {
  step: Step;
  draft: string;
  error: ErrorKey | null;
  /** Nothing can be sent now, but the person can go on writing. */
  isBlocked: boolean;
  onDraft: (text: string) => void;
  onSend: () => void;
}

/** Why the field is closed, or what to write. */
const PLACEHOLDERS = {
  ask: "field.ask",
  askAgain: "field.ask",
  waitAnswer: "field.waitAnswer",
  waitBetter: "field.waitAnswer",
  review: "field.review",
  lower: "field.lower",
  lastCard: "field.lower",
  rivalThinks: "field.rivalTurn",
  answer: "field.reply",
  answerBetter: "field.reply",
  rivalLowers: "field.rivalTurn",
  failed: "field.failed",
  stopped: "field.stopped",
  resting: "field.stopped",
} as const satisfies Record<Step, string>;

export function Composer({ step, draft, error: refusal, isBlocked, onDraft, onSend }: Props) {
  const { t } = useTranslation();
  // Some keyboards on phones go past the limit of the field.
  const isTooLong = draft.trim().length > MAX_MESSAGE_LENGTH;
  const error = isTooLong ? "error.tooLong" : refusal;
  const errorId = useId();
  const writing = writingAt(step);
  const isReady = writing !== null && draft.trim() !== "" && !isTooLong;
  const canSend = isReady && !isBlocked;
  const onKeyDown = (event: KeyboardEvent) => {
    // While an input method is composing, Enter only confirms the word.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (canSend) onSend();
  };

  return (
    <form
      className="mx-auto w-full max-w-[680px]"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) onSend();
      }}
    >
      <p id={errorId} role="alert" className="mb-1.5 text-[15px] text-error empty:hidden">
        {error && t(error)}
      </p>
      <div className="relative">
        <textarea
          rows={1}
          maxLength={MAX_MESSAGE_LENGTH}
          enterKeyHint="send"
          autoComplete="off"
          aria-label={t(writing ? `field.${writing}` : "field.message")}
          aria-invalid={error !== null}
          aria-describedby={error === null ? undefined : errorId}
          placeholder={t(PLACEHOLDERS[step])}
          readOnly={writing === null}
          data-next={writing !== null || undefined}
          value={writing === null ? "" : draft}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={onKeyDown}
          className="block field-sizing-content max-h-32 min-h-14 w-full resize-none rounded-lg border-2 border-edge bg-white py-3.5 pr-15 pl-4 leading-6 placeholder:text-hint read-only:border-line read-only:bg-surface focus-visible:border-blue focus-visible:outline-2 focus-visible:outline-offset-0"
        />
        <button
          type="submit"
          aria-label={t("action.send")}
          disabled={!isReady}
          aria-disabled={isBlocked || undefined}
          aria-describedby={isBlocked ? NOTICE_ID : undefined}
          className="absolute right-1.5 bottom-1.5 grid size-11 place-items-center rounded-[5px] bg-blue text-white transition-colors not-aria-disabled:enabled:hover:bg-ink disabled:bg-mist disabled:text-hint aria-disabled:bg-mist aria-disabled:text-hint"
        >
          <ArrowUp className="size-5.5" />
        </button>
      </div>
    </form>
  );
}
