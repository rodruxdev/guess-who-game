import { useState } from "react";
import { TRANSLATIONS } from "../i18n";
import { MessagePage } from "./MessagePage";
import { safeLanguage } from "./safeLanguage";

/** Reads its texts directly, because the translation library could be what failed. */
export function ErrorScreen({ hasUnfinishedGame }: { hasUnfinishedGame: () => boolean }) {
  const [language] = useState(safeLanguage);
  const [isGameKept] = useState(hasUnfinishedGame);
  const { board, crash } = TRANSLATIONS[language];
  return (
    <MessagePage
      language={language}
      title={crash.title}
      button={board.reload}
      onClick={() => location.reload()}
    >
      <p>{crash.text}</p>
      {isGameKept && <p>{crash.saved}</p>}
    </MessagePage>
  );
}
