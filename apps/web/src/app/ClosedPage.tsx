import { useTranslation } from "react-i18next";
import type { Language } from "@whox-that/core/shared";
import type { ClosedReason } from "../session";
import { MessagePage } from "./MessagePage";

interface Props {
  reason: ClosedReason;
  language: Language;
  onPlayHere: () => void;
  onHome: () => void;
}

/** Why the game that was on the screen can't go on here. */
export function ClosedPage({ reason, language, onPlayHere, onHome }: Props) {
  const { t } = useTranslation();
  const [name, button, onClick] =
    reason === "opened_elsewhere"
      ? (["otherPlace", t("otherTab.playHere"), onPlayHere] as const)
      : reason === "new_version"
        ? (["newVersion", t("board.reload"), () => location.reload()] as const)
        : reason === "room_closed" || reason === "room_not_found"
          ? (["roomClosed", t("action.home"), onHome] as const)
          : (["gameLost", t("action.home"), onHome] as const);
  return (
    <MessagePage language={language} title={t(`${name}.title`)} button={button} onClick={onClick}>
      <p>{t(`${name}.text`)}</p>
    </MessagePage>
  );
}
