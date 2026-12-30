import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TIMER_MINUTES } from "@whox-that/core/game";
import { type Language, LANGUAGES } from "@whox-that/core/shared";
import { TRANSLATIONS } from "../i18n";
import type { NewRoom } from "../session";
import { type RoomEntry, RoomForm } from "./RoomForm";
import { Choices } from "./ui/Choices";

interface Props {
  entry: RoomEntry;
  /** Of the screens. The chat starts with the same one. */
  language: Language;
  onCreate: (room: NewRoom) => void;
}

export function CreateRoom({ entry, language, onCreate }: Props) {
  const { t } = useTranslation();
  const [callMode, setCallMode] = useState(false);
  const [chatLanguage, setChatLanguage] = useState(language);
  const [timerMinutes, setTimerMinutes] = useState<NewRoom["timerMinutes"]>(null);
  return (
    <RoomForm
      entry={entry}
      title={t("room.createTitle")}
      submit={t("room.create")}
      onSubmit={(nickname) =>
        // A call has no turns, so the server refuses it with a timer.
        onCreate({ language: chatLanguage, timerMinutes: callMode ? null : timerMinutes, callMode, nickname })
      }
    >
      <p>{t("room.createHelp")}</p>
      <Choices
        label={t("room.mode")}
        options={[
          { value: false, text: t("room.withChat") },
          { value: true, text: t("room.onCall") },
        ]}
        value={callMode}
        onChange={setCallMode}
      />
      <p aria-live="polite" className="empty:hidden">
        {callMode && t("room.callHelp")}
      </p>
      {!callMode && (
        <>
          <Choices
            label={t("room.language")}
            options={LANGUAGES.map((value) => ({ value, text: TRANSLATIONS[value].languageName, lang: value }))}
            value={chatLanguage}
            onChange={setChatLanguage}
          />
          <Choices
            label={t("room.minutes")}
            options={[{ value: null, text: t("room.noTimer") }, ...TIMER_MINUTES.map((value) => ({ value, text: value }))]}
            value={timerMinutes}
            onChange={setTimerMinutes}
          />
        </>
      )}
    </RoomForm>
  );
}
