import { type ReactNode, useState } from "react";
import { TRANSLATIONS } from "../i18n";
import { MessagePage } from "./MessagePage";
import { safeLanguage } from "./safeLanguage";
import { useOnlyTab } from "./useOnlyTab";

/**
 * Shows the game in one tab of the browser. The others say so and offer to play there instead,
 * because two games at once would overwrite the only save.
 */
export function OneTab({ children }: { children: ReactNode }) {
  const { place, playHere } = useOnlyTab();
  if (place === "unknown") return null;
  return place === "here" ? children : <OtherTab onPlayHere={playHere} />;
}

function OtherTab({ onPlayHere }: { onPlayHere: () => void }) {
  const [language] = useState(safeLanguage);
  const { title, text, playHere } = TRANSLATIONS[language].otherTab;
  return (
    <MessagePage language={language} title={title} button={playHere} onClick={onPlayHere}>
      <p>{text}</p>
    </MessagePage>
  );
}
