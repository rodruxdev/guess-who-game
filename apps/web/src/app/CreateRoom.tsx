import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TIMER_MINUTES } from "@whox-that/core/game";
import type { Language } from "@whox-that/core/shared";
import type { NewRoom } from "../session";
import { type RoomEntry, RoomForm } from "./RoomForm";
import { Choices } from "./ui/Choices";

interface Props {
  entry: RoomEntry;
  /** Of the screens. The server still asks for one, but each person reads the game in theirs. */
  language: Language;
  onCreate: (room: NewRoom) => void;
}

export function CreateRoom({ entry, language, onCreate }: Props) {
  const { t } = useTranslation();
  const [callMode, setCallMode] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState<NewRoom["timerMinutes"]>(null);
  return (
    <RoomForm
      entry={entry}
      title={t("room.createTitle")}
      submit={t("room.create")}
      onSubmit={(nickname) =>
        // A call has no turns, so the server refuses it with a timer.
        onCreate({ language, timerMinutes: callMode ? null : timerMinutes, callMode, nickname })
      }
    >
      <p>{t("room.createHelp")}</p>
      <Choices
        label={t("room.mode")}
        options={[
          { value: false, text: t("room.withTurns") },
          { value: true, text: t("room.onCall") },
        ]}
        value={callMode}
        onChange={setCallMode}
      />
      <p aria-live="polite">{t(callMode ? "room.callHelp" : "room.turnsHelp")}</p>
      {!callMode && (
        <Choices
          label={t("room.minutes")}
          options={[{ value: null, text: t("room.noTimer") }, ...TIMER_MINUTES.map((value) => ({ value, text: value }))]}
          value={timerMinutes}
          onChange={setTimerMinutes}
        />
      )}
    </RoomForm>
  );
}
