import type { i18n as I18n } from "i18next";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { I18nextProvider } from "react-i18next";
import { rememberLanguage } from "../i18n";
import type { GameSession } from "../session";
import type { Language } from "../shared";
import { BoardArea } from "./board/BoardArea";
import { ChooseScreen } from "./ChooseScreen";
import { EndingScreen } from "./EndingScreen";
import { GameScreen } from "./GameScreen";
import { HomeScreen } from "./HomeScreen";
import { useSmallScreen } from "./hooks";
import { APP_TITLE } from "./title";

type Screen = "home" | "choose" | "game" | "ending";

/** How the board and the controls share the page. */
const LAYOUTS: Readonly<Record<Screen, string>> = {
  home: "h-dvh overflow-hidden small:h-auto small:min-h-dvh small:grid-cols-1 small:grid-rows-[clamp(150px,26dvh,260px)_1fr] small:overflow-visible land:h-dvh land:grid-cols-[2fr_3fr] land:grid-rows-1 land:overflow-hidden",
  choose:
    "h-dvh overflow-hidden small:grid-cols-1 small:grid-rows-[minmax(0,1fr)_auto] land:grid-cols-[minmax(0,1fr)_280px] land:grid-rows-1",
  game: "h-dvh overflow-hidden small:grid-cols-1 small:grid-rows-[auto_minmax(0,1fr)_auto] land:grid-cols-[minmax(0,1fr)_auto] land:grid-rows-[auto_minmax(0,1fr)]",
  ending: "h-dvh overflow-hidden small:h-auto small:min-h-dvh small:grid-cols-1 small:overflow-visible",
};

interface Props {
  session: GameSession;
  i18n: I18n;
}

export function GameApp({ session, i18n }: Props) {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const { status, view, characters, language, summary } = snapshot;
  const isSmall = useSmallScreen();
  const [picked, setPicked] = useState<string | null>(null);
  const [isChatOpen, setChatOpen] = useState(false);

  const screen: Screen =
    status === "idle"
      ? "home"
      : status === "ended"
        ? "ending"
        : status === "loading" || view?.phase === "choosing"
          ? "choose"
          : "game";
  const isChoosing = view?.phase === "choosing";

  useEffect(() => {
    document.title = APP_TITLE;
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    session.prepare();
    // Another tab may be playing now, so this one must not go on with the rival or the save.
    return session.leave;
  }, [session]);

  const page = useRef<HTMLDivElement>(null);
  const shownScreen = useRef(screen);
  useEffect(() => {
    if (shownScreen.current === screen) return;
    shownScreen.current = screen;
    page.current?.querySelector<HTMLElement>("h1")?.focus();
  }, [screen]);

  const changeLanguage = (next: Language) => {
    void i18n.changeLanguage(next);
    session.setLanguage(next);
    rememberLanguage(next);
  };
  /** Nothing chosen or opened in one game stays for the next. */
  const enter = (open: () => unknown) => {
    setPicked(null);
    setChatOpen(false);
    open();
  };
  const toggleCard = (position: number) => {
    const card = view?.own.cards[position];
    if (!card) return;
    if (isChoosing) setPicked(card.character);
    else session.act({ type: "setCard", position, down: !card.down });
  };

  return (
    <I18nextProvider i18n={i18n}>
      <div
        ref={page}
        className={`grid grid-cols-[minmax(0,1fr)_clamp(360px,33vw,470px)] grid-rows-1 bg-paper ${LAYOUTS[screen]}`}
      >
        <BoardArea
          className={
            screen === "ending"
              ? "small:hidden"
              : screen === "game"
                ? "small:row-start-2 land:col-span-2"
                : ""
          }
          isInert={!view || status === "ended" || (isSmall && isChatOpen)}
          view={view}
          characters={characters}
          picked={isChoosing ? picked : null}
          isSmall={isSmall}
          onToggleCard={toggleCard}
        />
        {screen === "home" && (
          <HomeScreen
            language={language}
            canResume={snapshot.canResume}
            onLanguage={changeLanguage}
            onStart={() => enter(() => void session.start())}
            onResume={() => enter(session.resume)}
          />
        )}
        {screen === "choose" && (
          <ChooseScreen
            characters={isChoosing ? characters : []}
            picked={picked}
            hasFailed={snapshot.error !== null}
            onPick={setPicked}
            onConfirm={(character) => enter(() => session.act({ type: "choose", character }))}
            onRetry={session.retry}
            onHome={() => enter(session.leave)}
          />
        )}
        {screen === "game" && view && (
          <GameScreen
            session={session}
            snapshot={snapshot}
            view={view}
            isSmall={isSmall}
            isChatOpen={isChatOpen}
            onChatOpen={setChatOpen}
          />
        )}
        {screen === "ending" && view && summary && (
          <EndingScreen
            summary={summary}
            view={view}
            characters={characters}
            onAgain={() => enter(() => void session.rematch())}
            onHome={() => enter(session.leave)}
          />
        )}
      </div>
    </I18nextProvider>
  );
}
