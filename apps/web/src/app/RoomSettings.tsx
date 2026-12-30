import { useTranslation } from "react-i18next";
import type { RoomMessage } from "@whox-that/core/protocol";
import { TRANSLATIONS } from "../i18n";

/** What the person who created the room has chosen. The friend only learns it here. */
export function RoomSettings({ settings }: Pick<RoomMessage, "settings">) {
  const { t } = useTranslation();
  const { language, timerMinutes, callMode } = settings;
  const look = "text-[15px] text-muted land:leading-tight";
  if (callMode) return <p className={look}>{t("room.callHelp")}</p>;
  const lines = [
    { name: t("room.language"), value: TRANSLATIONS[language].languageName, lang: language },
    {
      name: t("room.timer"),
      value: timerMinutes === null ? t("room.noTimer") : t("time.minutes", { count: timerMinutes }),
    },
  ];
  return (
    <dl className={look}>
      {lines.map(({ name, value, lang }) => (
        <div key={name} className="flex flex-wrap gap-x-1.5">
          <dt>{name}:</dt>
          <dd lang={lang}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
