import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { type Language, LANGUAGES } from "@whox-that/core/shared";
import { TRANSLATIONS } from "../i18n";
import type { NewRoom } from "../session";
import { type RoomEntry, RoomForm } from "./RoomForm";

interface Props {
  entry: RoomEntry;
  /** Of the screens. The chat starts with the same one. */
  language: Language;
  onCreate: (room: NewRoom) => void;
}

export function CreateRoom({ entry, language, onCreate }: Props) {
  const { t } = useTranslation();
  const [chatLanguage, setChatLanguage] = useState(language);
  const group = useId();
  return (
    <RoomForm
      entry={entry}
      title={t("room.createTitle")}
      submit={t("room.create")}
      onSubmit={(nickname) => onCreate({ language: chatLanguage, timerMinutes: null, callMode: false, nickname })}
    >
      <p>{t("room.createHelp")}</p>
      {/* The settings of the room, one group for each. */}
      <fieldset>
        <legend className="mb-1.5 text-[15px] text-muted">{t("room.language")}</legend>
        <div className="flex flex-wrap gap-2">
          {LANGUAGES.map((option) => (
            <label
              key={option}
              lang={option}
              className="relative grid min-h-11 cursor-pointer place-items-center rounded-md border-2 border-edge px-4 has-checked:border-blue has-checked:bg-blue has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue"
            >
              <input
                type="radio"
                name={group}
                className="sr-only"
                checked={option === chatLanguage}
                onChange={() => setChatLanguage(option)}
              />
              {TRANSLATIONS[option].languageName}
            </label>
          ))}
        </div>
      </fieldset>
    </RoomForm>
  );
}
