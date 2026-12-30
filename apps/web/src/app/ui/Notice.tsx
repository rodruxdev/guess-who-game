import { useTranslation } from "react-i18next";
import type { ErrorKey } from "../refusals";

/** A line that must be seen now. Only for the eyes, because GameApp says the same to screen readers once. */
export function Notice({ text, className = "" }: { text: ErrorKey; className?: string }) {
  const { t } = useTranslation();
  return (
    <p
      aria-hidden="true"
      className={`rounded-md border-2 border-error bg-paper px-4 py-1.5 text-center font-semibold text-error ${className}`}
    >
      {t(text)}
    </p>
  );
}
