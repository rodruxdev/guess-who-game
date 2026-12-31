import { useState } from "react";
import { TRANSLATIONS } from "../i18n";
import { MessagePage } from "./MessagePage";
import { safeLanguage } from "./safeLanguage";

/** Reads its texts directly, because the translation library could be what failed. */
export function ErrorScreen() {
  const [language] = useState(safeLanguage);
  const { board, crash } = TRANSLATIONS[language];
  return (
    <MessagePage language={language} title={crash.title} button={board.reload} onClick={() => location.reload()}>
      <p>{crash.text}</p>
    </MessagePage>
  );
}
