import { useTranslation } from "react-i18next";
import type { RoomMessage } from "@whox-that/core/protocol";
import { TRANSLATIONS } from "../i18n";
import { CopyLink } from "./CopyLink";
import type { ErrorKey } from "./refusals";
import { SendButton } from "./ui/SendButton";

interface Props {
  room: RoomMessage;
  /** What the last friend did, such as leaving. */
  news: string | null;
  isSending: boolean;
  error: ErrorKey | null;
  onLeave: () => void;
}

/** The person is alone in the room. */
export function WaitingRoom({ room: { code, settings }, news, isSending, error, onLeave }: Props) {
  const { t } = useTranslation();
  return (
    <main className="flex min-h-0 flex-col justify-center gap-6 overflow-y-auto px-10 py-5 max-[1000px]:px-6 small:gap-4 small:overflow-visible small:px-5 land:overflow-y-auto">
      <div>
        <h1 tabIndex={-1} className="text-3xl small:text-2xl">
          {t("room.waiting")}
        </h1>
        <p role="status" className="mt-2 text-lg font-semibold wrap-anywhere empty:hidden">
          {news}
        </p>
      </div>
      <div>
        <p className="text-lg">{t("room.send")}</p>
        <p className="mt-2 w-fit rounded-lg border-4 border-blue px-5 py-2 text-[clamp(34px,4vw,56px)] leading-tight font-semibold tracking-[0.12em]">
          <span aria-hidden="true">{code}</span>
          {/* One by one, or a screen reader would try to read it as a word. */}
          <span className="sr-only">{[...code].join(" ")}</span>
        </p>
      </div>
      <dl className="text-[15px] text-muted">
        <div className="flex flex-wrap gap-x-1.5">
          <dt>{t("room.language")}:</dt>
          <dd lang={settings.language}>{TRANSLATIONS[settings.language].languageName}</dd>
        </div>
      </dl>
      <div className="grid gap-3">
        <CopyLink code={code} look="primary" />
        <SendButton look="outline" className="min-h-12" isBlocked={isSending} onClick={onLeave}>
          {t("room.leave")}
        </SendButton>
        {error && (
          <p role="alert" className="text-error">
            {t(error)}
          </p>
        )}
      </div>
    </main>
  );
}
