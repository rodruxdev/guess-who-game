import { useState } from "react";
import { useTranslation } from "react-i18next";
import { linkTo } from "./roomCode";
import { Button } from "./ui/Button";

interface Props {
  code: string;
  look: "primary" | "outline";
}

/** Copies the link of the room, or shows it if the browser refuses. */
export function CopyLink({ code, look }: Props) {
  const { t } = useTranslation();
  const [result, setResult] = useState<"copied" | "refused" | null>(null);
  const copy = async () => {
    // So a screen reader also hears it the second time.
    setResult(null);
    try {
      // Only on https and localhost.
      await navigator.clipboard.writeText(linkTo(code));
      setResult("copied");
    } catch {
      setResult("refused");
    }
  };
  return (
    <div className="grid min-w-0 flex-1 gap-2">
      <Button look={look} className="min-h-12 text-lg" onClick={() => void copy()}>
        {t("room.copy")}
      </Button>
      <p role="status" className="text-[15px] empty:hidden">
        {result && t(result === "copied" ? "room.copied" : "room.copyByHand")}
      </p>
      {result === "refused" && (
        <input
          readOnly
          aria-label={t("room.copyByHand")}
          value={linkTo(code)}
          onFocus={(event) => event.target.select()}
          className="min-h-12 w-full min-w-0 rounded-md border-2 border-edge bg-white px-3.5"
        />
      )}
    </div>
  );
}
