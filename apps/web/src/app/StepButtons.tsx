import { type Ref, useId } from "react";
import { type GameView, SURRENDER_FROM, UNKNOWN_DRAW } from "@whox-that/core/game";
import { useGameTexts } from "./friend";
import { isChoosingRival, isWaiting, type Step, writingAt } from "./step";
import { once, type StepAction, type StepActions } from "./stepActions";
import { Button } from "./ui/Button";
import { SendButton } from "./ui/SendButton";

function ActionButton({ action, isMain, isBlocked }: { action: StepAction; isMain: boolean; isBlocked: boolean }) {
  const { label, onClick, sends = false, isReply, hasName } = action;
  return (
    <SendButton
      look={isMain ? "primary" : "outline"}
      isBlocked={sends && isBlocked}
      className={`${isReply ? "" : "min-h-12"} ${hasName ? "wrap-anywhere" : ""}`}
      data-next={isMain || undefined}
      onClick={onClick}
    >
      {label}
    </SendButton>
  );
}

interface ChatButtonsProps {
  step: Step;
  view: GameView;
  actions: StepActions;
  /** What a friend asks, next to its answers. */
  question: string | null;
  /** Nothing can be sent now. */
  isBlocked: boolean;
  /** Only when the chat covers the board. */
  onToBoard: (() => void) | null;
}

/** Next to the field: everything the step offers, with the main button last. */
export function ChatButtons(props: ChatButtonsProps) {
  const { step, view, actions: { main, others }, question, isBlocked, onToBoard } = props;
  const t = useGameTexts();
  const questionId = useId();
  const needsBoard = step === "lower" || step === "lastCard";
  return (
    <div
      className={`mx-auto flex w-full max-w-[680px] flex-wrap gap-2 pt-1 pb-2.5 text-[15px] empty:hidden land:order-1 land:pb-1.5 ${
        // Then a keyboard is open, and a friend has none.
        view.mode === "ai" ? "tight:hidden" : ""
      } ${question === null ? "justify-end" : "rounded-md *:[button]:min-h-12 *:[button]:flex-1"}`}
      // The step starts at the question. An answer can't be taken back, so none of them gets the focus by itself.
      {...(question !== null && { role: "group", "aria-labelledby": questionId, tabIndex: -1, "data-next": true })}
    >
      {question !== null && (
        // For the eyes, it is the last message, right over the answers.
        <p id={questionId} className="sr-only">
          {question}
        </p>
      )}
      {writingAt(step) === "answer" && view.own.unknownCount >= SURRENDER_FROM && (
        <p className="w-full text-[15px] text-muted">
          {t("surrenderOffer", { count: view.own.unknownCount, limit: UNKNOWN_DRAW })}
        </p>
      )}
      {needsBoard && onToBoard ? (
        <Button look="primary" data-next onClick={once(onToBoard)}>
          {t("action.toBoard")}
        </Button>
      ) : (
        [...others, ...(main ? [main] : [])].map((action) => (
          <ActionButton key={action.key} action={action} isMain={action === main} isBlocked={isBlocked} />
        ))
      )}
    </div>
  );
}

interface BoardButtonsProps {
  ref: Ref<HTMLDivElement>;
  step: Step;
  actions: StepActions;
  isBlocked: boolean;
  /** Messages that arrived while the chat was closed. */
  unread: number;
  isCovered: boolean;
  onOpenChat: () => void;
}

/**
 * Under the board of a small screen: the next step first. It is in the chat, unless the
 * main button can be pressed here. Replies are left out, because their message isn't here.
 */
export function BoardButtons(props: BoardButtonsProps) {
  const { ref, step, actions, isBlocked, unread, isCovered, onOpenChat } = props;
  const t = useGameTexts();
  const main = actions.main?.isReply ? undefined : actions.main;
  const others = actions.others.filter(({ isReply }) => !isReply);
  const buttonOf = (action: StepAction) => (
    <ActionButton key={action.key} action={action} isMain={action === main} isBlocked={isBlocked} />
  );
  // Then the texts are long. A portrait phone has two lines of buttons, and a phone on its side, one under the board.
  const isLong = isChoosingRival(step);
  const chatButton = (
    <Button
      key="chat"
      look={main || isWaiting(step) ? "outline" : "primary"}
      // With more buttons after it, it takes its own line on a portrait phone. On its side, a long name takes several.
      className={`min-h-12 wrap-anywhere ${isLong ? "" : "land:max-w-60 land:whitespace-normal"} ${
        !main && others.length > 0 ? "basis-full! land:basis-auto!" : ""
      }`}
      data-next={!main || undefined}
      onClick={onOpenChat}
    >
      {t(`next.${step}`)}
      {unread > 0 && (
        <>
          <span
            aria-hidden="true"
            className="ml-2 inline-grid size-6 place-items-center rounded-[5px] bg-ink text-sm text-white"
          >
            {unread}
          </span>
          <span className="sr-only">, {t("next.unread", { count: unread })}</span>
        </>
      )}
    </Button>
  );
  return (
    <div
      ref={ref}
      inert={isCovered}
      className={`row-start-3 flex flex-wrap gap-2 bg-paper px-4 pt-2 pb-[max(10px,env(safe-area-inset-bottom))] land:*:flex-auto land:flex-nowrap land:px-3 land:py-1 land:whitespace-nowrap ${
        isLong ? "*:flex-auto land:col-span-2" : "*:flex-1 land:col-start-2 land:row-start-1"
      }`}
    >
      {!main
        ? [chatButton, ...others.map(buttonOf)]
        : isLong
          ? [buttonOf(main), chatButton, ...others.map(buttonOf)]
          : [buttonOf(main), ...others.map(buttonOf), chatButton]}
    </div>
  );
}
