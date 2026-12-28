import { useEffect, useRef, useState } from "react";
import { detectLanguage, TRANSLATIONS } from "../i18n";
import type { Language } from "../shared";
import { Button } from "./ui/Button";

function findLanguage(): Language {
  try {
    return detectLanguage();
  } catch {
    return "en";
  }
}

/** Reads its texts directly, because the translation library could be what failed. */
export function ErrorScreen({ hasUnfinishedGame }: { hasUnfinishedGame: () => boolean }) {
  const [language] = useState(findLanguage);
  const [isGameKept] = useState(hasUnfinishedGame);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const { board, crash } = TRANSLATIONS[language];

  return (
    <main
      lang={language}
      className="grid min-h-dvh place-content-center justify-items-center gap-6 bg-paper p-6 text-center"
    >
      <h1 ref={title} tabIndex={-1} className="text-3xl small:text-xl">
        {crash.title}
      </h1>
      <div className="grid max-w-[60ch] gap-2">
        <p>{crash.text}</p>
        {isGameKept && <p>{crash.saved}</p>}
      </div>
      <Button look="primary" className="min-h-12" onClick={() => location.reload()}>
        {board.reload}
      </Button>
    </main>
  );
}
