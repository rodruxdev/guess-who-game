import type { i18n as I18n } from "i18next";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { I18nextProvider } from "react-i18next";
import { rememberLanguage } from "../i18n";
import type { GameSession, Opponent } from "../session";
import type { Language } from "@whox-that/core/shared";
import { BoardArea } from "./board/BoardArea";
import { ChooseScreen } from "./ChooseScreen";
import { ClosedPage } from "./ClosedPage";
import { EndingScreen } from "./EndingScreen";
import { GameScreen } from "./GameScreen";
import { HomeScreen } from "./HomeScreen";
import { useSmallScreen } from "./hooks";
import { NoAiDialog } from "./NoAiDialog";
import { refusalKey } from "./refusals";
import { APP_TITLE } from "./title";
import { NOTICE_ID } from "./ui/SendButton";
import { useActions } from "./useActions";
import { useReports } from "./useReports";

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
  const { place, connection, closed, me, entering, homeCards } = snapshot;
  // After "Play again", the game that has ended stays on the screen until the next one arrives.
  const [last, setLast] = useState(snapshot.game);
  const game = snapshot.game ?? (place === null ? null : last);
  if (game !== last) setLast(game);

  const [language, setLanguage] = useState(i18n.language as Language);
  const isSmall = useSmallScreen();
  const { act, chooseRival, isSending, error, forgetError } = useActions(session, game);
  const reports = useReports(session, game);
  // Both have the id of their game, because nothing chosen or opened in one stays for the next.
  const [pick, setPick] = useState({ gameId: "", character: "" });
  const [chatOpenIn, setChatOpenIn] = useState("");
  /** The refusal of the AI whose dialog was closed. The next one is another object. */
  const [dismissed, setDismissed] = useState<typeof entering | null>(null);

  const view = game?.view ?? null;
  const screen: Screen = !view
    ? "home"
    : view.phase === "ended"
      ? "ending"
      : view.phase === "choosing"
        ? "choose"
        : "game";
  const picked = screen === "choose" && pick.gameId === game?.id ? pick.character : null;
  const isChatOpen = chatOpenIn === game?.id;
  const isEntering = entering.status === "asking" || (place !== null && snapshot.game === null);
  const isBlocked = isSending || connection !== "connected";
  const isLost = connection === "lost";
  /** Next to the buttons that enter a game. */
  const entryError =
    entering.status === "refused" ? refusalKey(entering) : isEntering && isLost ? "connection.lost" : null;
  /** Over the board. The error is also in the chat, but on a small screen the chat may be closed. */
  const isErrorHidden = screen === "game" && isSmall && !isChatOpen;
  const notice = isEntering ? null : isLost ? "connection.lost" : isErrorHidden ? error : null;

  useEffect(() => {
    document.title = APP_TITLE;
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    session.goHome();
    // Another tab may be playing now, so this one must not take the game back.
    return session.stop;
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
    setLanguage(next);
    rememberLanguage(next);
  };
  const pickCharacter = (character: string) => setPick({ gameId: game?.id ?? "", character });
  const pressCard = (position: number) => {
    const card = view?.own.cards[position];
    if (!card) return;
    if (screen === "choose") pickCharacter(card.character);
    else void act({ type: "setCard", position, down: !card.down });
  };
  const newGame = (opponent: Opponent) => void session.newGame(opponent, language);

  // The final screen needs nothing else from the server.
  if (closed !== null && snapshot.game?.view.phase !== "ended") {
    return (
      <I18nextProvider i18n={i18n}>
        <ClosedPage reason={closed} language={language} onPlayHere={session.watchAgain} onHome={session.goHome} />
      </I18nextProvider>
    );
  }

  return (
    <I18nextProvider i18n={i18n}>
      <p id={NOTICE_ID} aria-live="polite" className="sr-only">
        {notice && i18n.t(notice)}
      </p>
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
          isCovered={isSmall && isChatOpen}
          notice={notice}
          view={view}
          characters={game?.characters ?? homeCards}
          picked={picked}
          canPress={screen === "choose" ? !isSending : connection === "connected"}
          isSmall={isSmall}
          onPressCard={pressCard}
        />
        {screen === "home" && (
          <HomeScreen
            language={language}
            me={me}
            isEntering={isEntering}
            error={entryError}
            onLanguage={changeLanguage}
            onNewGame={newGame}
            onResume={session.resume}
            onAskAgain={session.goHome}
          />
        )}
        {screen === "choose" && game && (
          <ChooseScreen
            characters={game.characters}
            picked={picked}
            isBlocked={isBlocked}
            error={error}
            onPick={pickCharacter}
            onConfirm={(character) => void act({ type: "choose", character })}
            onHome={session.goHome}
          />
        )}
        {screen === "game" && game && (
          <GameScreen
            game={game}
            isSmall={isSmall}
            isChatOpen={isChatOpen}
            isBlocked={isBlocked}
            isLost={isLost}
            error={error}
            reports={reports}
            onAct={act}
            onChooseRival={chooseRival}
            onForgetError={forgetError}
            onChatOpen={(isOpen) => setChatOpenIn(isOpen ? game.id : "")}
            onTryAgain={session.watchAgain}
            onLeave={session.goHome}
          />
        )}
        {screen === "ending" && game?.summary && (
          <EndingScreen
            game={game}
            summary={game.summary}
            isEntering={isEntering}
            error={entryError}
            reports={reports}
            isClosed={closed !== null}
            isBlocked={isBlocked || isEntering}
            isLost={isLost}
            // The same rival. The simple one may have taken over from the AI.
            onAgain={() => newGame(game.hasAiAnswers ? "ai" : "simple")}
            onHome={session.goHome}
          />
        )}
      </div>
      {entering.status === "withoutAi" && entering !== dismissed && (
        <NoAiDialog
          reason={entering.code}
          onPlaySimple={() => newGame("simple")}
          onClose={() => setDismissed(entering)}
        />
      )}
    </I18nextProvider>
  );
}
