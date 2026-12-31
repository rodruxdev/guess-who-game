import { useTranslation } from "react-i18next";
import type { RoomMessage } from "@whox-that/core/protocol";

/** What the person who created the room has chosen. The friend only learns it here. */
export function RoomSettings({ settings: { timerMinutes, callMode } }: Pick<RoomMessage, "settings">) {
  const { t } = useTranslation();
  const timer = timerMinutes === null ? t("room.noTimer") : t("time.minutes", { count: timerMinutes });
  return (
    <p className="text-[15px] text-muted land:leading-tight">
      {callMode ? t("room.callHelp") : `${t("room.timer")}: ${timer}`}
    </p>
  );
}
