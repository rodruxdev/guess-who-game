import { useEffect, useRef } from "react";
import type { Step } from "./step";

interface Options {
  step: Step | "calling";
  isSmall: boolean;
  isChatShown: boolean;
  isDialogOpen: boolean;
  /** Then the friend's notice has a button of its own, which can disappear. */
  isAway: boolean;
}

/**
 * Where the focus goes during a game. The control that a step needs next has `data-next`.
 *
 * 1. On a small screen, opening the chat moves the focus to the next control of the chat,
 *    and closing it, to the next one of the board.
 * 2. When a step changes, a dialog closes or the friend comes back, the focus stays where the player put it. It only
 *    moves to the next control if it was lost with a button that disappeared, if it is in a
 *    field that was closed, or if it was moved here before and that control is not the next one now.
 * 3. While the rival acts there may be no next control. Then a lost focus goes to the message field. With a friend
 *    there is no field, so it goes to the messages.
 * 4. Nothing moves while a dialog is open. The dialog takes the focus and gives it back (ui/Dialog.tsx).
 */
export function useGameFocus({ step, isSmall, isChatShown, isDialogOpen, isAway }: Options) {
  const chat = useRef<HTMLElement>(null);
  const boardButtons = useRef<HTMLDivElement>(null);
  const movedTo = useRef<Element | null>(null);

  const focusNext = (scope: HTMLElement | null) => {
    const target = scope?.querySelector<HTMLElement>("[data-next]") ?? null;
    target?.focus();
    movedTo.current = target;
  };

  const isCovering = isSmall && isChatShown;
  const wasCovering = useRef(isCovering);
  useEffect(() => {
    if (wasCovering.current === isCovering) return;
    wasCovering.current = isCovering;
    if (isSmall) focusNext(isCovering ? chat.current : boardButtons.current);
  }, [isCovering, isSmall]);

  useEffect(() => {
    if (isDialogOpen) return;
    const { activeElement } = document;
    const isLost = activeElement === null || activeElement === document.body;
    const isClosedField = activeElement instanceof HTMLTextAreaElement && activeElement.readOnly;
    const isStale = activeElement === movedTo.current && !activeElement?.matches("[data-next]");
    if (isLost || isClosedField || isStale) focusNext(isChatShown ? chat.current : boardButtons.current);
    if (document.activeElement !== document.body) return;
    const rest = chat.current?.querySelector("textarea") ?? chat.current?.querySelector<HTMLElement>("[role=log]");
    rest?.focus();
    movedTo.current = rest ?? null;
  }, [step, isDialogOpen, isChatShown, isAway]);

  return { chat, boardButtons };
}
