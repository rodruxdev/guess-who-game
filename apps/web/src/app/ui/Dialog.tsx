import { type ReactNode, useEffect, useId, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /**
   * Buttons, with the safe one first: it gets the focus unless something comes before. A link after the text has
   * `data-more` and doesn't get it, because on a small screen that would hide the start of the text.
   */
  actions: ReactNode;
  wide?: boolean;
  /** For the ones that send something. They cover the line of the page that says that there is no connection. */
  isLost?: boolean;
}

/** A native modal dialog: the browser keeps the focus inside and gives it back. */
export function Dialog({ title, onClose, children, actions, wide = false, isLost = false }: Props) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = document.activeElement;
    element.showModal();
    // Some browsers would focus the scrolling text instead.
    element.querySelector<HTMLElement>("input, button:enabled:not([data-more])")?.focus();
    // The browser can close it by itself, for example with Android's Back.
    const onClosed = () => {
      if (!element.open) close.current();
    };
    element.addEventListener("close", onClosed);
    return () => {
      element.removeEventListener("close", onClosed);
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className={`m-auto max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] flex-col overflow-hidden rounded-lg border-4 border-blue bg-paper text-ink backdrop:bg-veil open:flex ${
        wide ? "max-w-[860px]" : "max-w-[500px] land:max-w-[700px]"
      }`}
    >
      <div className="grid min-h-0 gap-4 overflow-y-auto wrap-anywhere px-5 pt-5 pb-4 sm:px-7">
        <h2 id={titleId} className="text-2xl">
          {title}
        </h2>
        {children}
        <p aria-live="polite" className="font-semibold text-error empty:hidden">
          {isLost && t("connection.lost")}
        </p>
      </div>
      <div className="flex flex-none flex-wrap justify-end gap-3 px-5 pt-1 pb-5 sm:px-7">{actions}</div>
    </dialog>
  );
}
