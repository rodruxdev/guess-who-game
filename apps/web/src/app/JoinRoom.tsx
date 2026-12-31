import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ROOM_CODE_LENGTH } from "@whox-that/core/protocol";
import type { Nickname } from "@whox-that/core/shared";
import { isRoomCode } from "./roomCode";
import { RoomCodeField } from "./RoomCodeField";
import { type RoomEntry, RoomForm } from "./RoomForm";

const ABOUT_THE_CODE = ["room_not_found", "room_full"] as const;

interface Props {
  entry: RoomEntry;
  /** From the home screen or from a link. It can be wrong. */
  code: string;
  onJoin: (code: string, nickname: Nickname | null) => void;
}

export function JoinRoom({ entry, code: written, onJoin }: Props) {
  const { t } = useTranslation();
  const [code, setCode] = useState(written);
  const [isWrong, setWrong] = useState(false);
  const { refusal, losing, ownRoom } = entry;
  const error = isWrong
    ? t("room.badCode", { count: ROOM_CODE_LENGTH })
    : refusal === "room_not_found"
      ? t("error.noRoom")
      : refusal === "room_full"
        ? t("error.roomFull")
        : null;
  return (
    <RoomForm
      entry={{ ...entry, losing: code.toUpperCase() === ownRoom ? null : losing }}
      title={t("room.joinTitle")}
      submit={t("home.join")}
      explained={ABOUT_THE_CODE}
      check={() => {
        setWrong(!isRoomCode(code));
        return isRoomCode(code);
      }}
      onSubmit={(nickname) => onJoin(code, nickname)}
    >
      <RoomCodeField
        code={code}
        error={error}
        onCode={(next) => {
          setCode(next);
          setWrong(false);
          entry.onForget();
        }}
      />
    </RoomForm>
  );
}
