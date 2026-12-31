import type { i18n as I18n } from "i18next";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { I18nextProvider } from "react-i18next";
import { rememberLanguage } from "../i18n";
import type { GameSession, Opponent, SessionSnapshot } from "../session";
import type { Language, Nickname } from "@whox-that/core/shared";
import { hasReadAboutAi, rememberAboutAi } from "./aboutAi";
import { AboutAiDialog } from "./AboutAiDialog";
import { AccountDialog } from "./AccountDialog";
import { BoardArea } from "./board/BoardArea";
import { CallScreen } from "./CallScreen";
import { CardsBack } from "./CardsBack";
import { ChooseScreen } from "./ChooseScreen";
import { ClosedPage } from "./ClosedPage";
import { CreateRoom } from "./CreateRoom";
import { EndingScreen } from "./EndingScreen";
import { FriendName, nameText } from "./friend";
import { GameScreen } from "./GameScreen";
import { HomeScreen } from "./HomeScreen";
import { useSmallScreen } from "./hooks";
import { JoinRoom } from "./JoinRoom";
import { NoAiDialog } from "./NoAiDialog";
import { refusalKey } from "./refusals";
import { type Losing, ReplaceDialog } from "./ReplaceDialog";
import { useRoomLink } from "./roomCode";
import { Rematch } from "./Rematch";
import type { RoomEntry } from "./RoomForm";
import { goOn, HOME, nextShown, type Screen } from "./shown";
import { SignInDialog } from "./SignInDialog";
import { ServerNow } from "./timeLeft";
import { APP_TITLE } from "./title";
import { NOTICE_ID } from "./ui/SendButton";
import { useAccount } from "./useAccount";
import { useActions } from "./useActions";
import { useReports } from "./useReports";
import { WaitingRoom } from "./WaitingRoom";

/** How the board and the controls share the page. */
const HOME_LAYOUT =
  "h-dvh overflow-hidden small:h-auto small:min-h-dvh small:grid-cols-1 small:grid-rows-[clamp(150px,26dvh,260px)_1fr] small:overflow-visible land:h-dvh land:grid-cols-[2fr_3fr] land:grid-rows-1 land:overflow-hidden";
/** Everything is next to the board, or under it on a portrait phone. Nothing covers it. */
const SIDE_LAYOUT =
  "h-dvh overflow-hidden small:grid-cols-1 small:grid-rows-[minmax(0,1fr)_auto] land:grid-cols-[minmax(0,1fr)_280px] land:grid-rows-1";
const LAYOUTS: Readonly<Record<Screen, string>> = {
  home: HOME_LAYOUT,
  waiting: HOME_LAYOUT,
  choose: SIDE_LAYOUT,
  call: SIDE_LAYOUT,
  game: "h-dvh overflow-hidden small:grid-cols-1 small:grid-rows-[auto_minmax(0,1fr)_auto] land:grid-cols-[minmax(0,1fr)_auto] land:grid-rows-[auto_minmax(0,1fr)]",
  ending: "h-dvh overflow-hidden small:h-auto small:min-h-dvh small:grid-cols-1 small:overflow-visible",
};

/** The place where the person is or can go back to, and what they lose with another one. */
function placeNow({ place, closed, game, me }: SessionSnapshot): { ownRoom: string | null; losing: Losing | null } {
  const isGone = closed !== null && closed !== "opened_elsewhere" && closed !== "new_version";
  const own = isGone ? null : (place ?? (me?.ok ? me.value.returnTo : null));
  if (own && "roomCode" in own) return { ownRoom: own.roomCode, losing: "room" };
  return { ownRoom: null, losing: own && game?.view.phase !== "ended" ? "game" : null };
}

interface Props {
  session: GameSession;
  i18n: I18n;
}

export function GameApp({ session, i18n }: Props) {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const { place, connection, closed, me, entering, homeCards } = snapshot;
  const [shownBefore, setShown] = useState(HOME);
  const shown = nextShown(shownBefore, snapshot);
  if (shown !== shownBefore) setShown(shown);
  const { screen, game, room, news } = shown;

  const [language, setLanguage] = useState(i18n.language as Language);
  const isSmall = useSmallScreen();
  const actions = useActions(session, snapshot);
  const { act, chooseRival, start, rematch, leaveRoom, isSending, error, sayMovedOn, forgetError } = actions;
  const reports = useReports(session, game);
  // These have the id of their game, because nothing chosen or opened in one stays for the next.
  const [pick, setPick] = useState({ gameId: "", character: "" });
  const [chatOpenIn, setChatOpenIn] = useState("");
  const [form, setForm] = useState<{ type: "create" } | { type: "join"; code: string } | null>(null);
  /** The rival of a new game, and what the person reads before it: who the AI is, or what they lose. */
  const [asked, setAsked] = useState<{ opponent: Opponent; about: "ai" | "losing" } | null>(null);
  const account = useAccount(snapshot);
  /** The refusal that the person has already seen. The next one is another object. */
  const [dismissed, setDismissed] = useState<typeof entering | null>(null);

  const view = game?.view ?? null;
  const hasChosen = view !== null && view.own.secret !== null;
  const picked = screen === "choose" ? (view?.own.secret ?? (pick.gameId === game?.id ? pick.character : null)) : null;
  const isChatOpen = chatOpenIn === game?.id;
  const isArriving = place !== null && snapshot.game === null && snapshot.room?.state !== "waiting";
  const isEntering = entering.status === "asking" || isArriving;
  const isBlocked = isSending || connection !== "connected";
  const isLost = connection === "lost";
  const refusal = entering.status === "refused" && entering !== dismissed ? entering.code : null;
  /** Next to the buttons that enter a game. A form says its own. */
  const entryError =
    refusal !== null && form === null ? refusalKey({ code: refusal }) : isEntering && isLost ? "connection.lost" : null;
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

  const accountDialog = useRef(account.dialog);
  useEffect(() => {
    const hasClosed = accountDialog.current !== null && account.dialog === null;
    accountDialog.current = account.dialog;
    // No button opened it, or its button is no longer there after signing out.
    if (hasClosed && document.activeElement === document.body) page.current?.querySelector<HTMLElement>("h1")?.focus();
  }, [account.dialog]);

  const forgetRefusal = () => setDismissed(entering);
  const showForm = (next: typeof form) => {
    forgetRefusal();
    setAsked(null);
    setForm(next);
  };
  useRoomLink((code) => {
    if (place === null || code.toUpperCase() !== placeNow(snapshot).ownRoom) showForm({ type: "join", code });
  });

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
  const { losing } = placeNow(snapshot);
  const newGame = (opponent: Opponent) => {
    setAsked(null);
    void session.newGame(opponent, language);
  };
  /** One dialog after the other, if they are needed. */
  const askForGame = (opponent: Opponent, knowsAi = hasReadAboutAi()) => {
    if (opponent === "ai" && !knowsAi) setAsked({ opponent, about: "ai" });
    else if (losing !== null) setAsked({ opponent, about: "losing" });
    else newGame(opponent);
  };
  const enterRoom = async (enter: () => Promise<boolean>) => {
    if (await enter()) setForm(null);
  };
  /** In a room, the friend must know it. A game against a rival waits. */
  const goHome = () => (room ? void leaveRoom() : session.goHome());

  const hasFailed = place === null && me?.ok === false;
  const isAsking = place === null && me === null;
  const entry: RoomEntry = {
    ...placeNow(snapshot),
    waiting: isEntering ? i18n.t("room.entering") : isAsking ? i18n.t("home.asking") : null,
    refusal: hasFailed ? me.code : refusal,
    onAskAgain: hasFailed ? session.goHome : null,
    onForget: forgetRefusal,
    onClose: () => showForm(null),
  };
  const roomForm =
    form?.type === "create" ? (
      <CreateRoom entry={entry} onCreate={(settings) => void enterRoom(() => session.newRoom(settings))} />
    ) : (
      form && (
        <JoinRoom
          key={form.code}
          entry={entry}
          code={form.code}
          onJoin={(code, nickname) => void enterRoom(() => session.joinRoom(code, nickname))}
        />
      )
    );

  // The final screen needs nothing else from the server.
  if (closed !== null && screen !== "ending") {
    return (
      <I18nextProvider i18n={i18n}>
        <ClosedPage reason={closed} language={language} onPlayHere={session.watchAgain} onHome={session.goHome} />
        {roomForm}
      </I18nextProvider>
    );
  }

  const nameOf = (name: Nickname | null) => nameText(i18n.t, language, name);
  const lastNews = news.at(-1);
  const newsText = lastNews ? i18n.t(`friend.${lastNews.what}`, { friend: nameOf(lastNews.name) }) : null;

  return (
    <I18nextProvider i18n={i18n}>
      <ServerNow value={session.serverNow}>
        <FriendName value={game?.rival.type === "person" ? nameOf(shown.friend) : null}>
          <p id={NOTICE_ID} aria-live="polite" className="sr-only">
            {notice && i18n.t(notice)}
          </p>
          <CardsBack game={game} positions={snapshot.cardsBack} />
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
              canPress={screen === "choose" ? !isSending && !hasChosen : connection === "connected"}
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
                onNewGame={askForGame}
                onCreateRoom={() => showForm({ type: "create" })}
                onJoinRoom={(code) => showForm({ type: "join", code })}
                onResume={session.resume}
                onAskAgain={session.goHome}
                news={account.news}
                onSignIn={() => account.open("signIn")}
                onAccount={() => account.open("account")}
              />
            )}
            {screen === "waiting" && room && (
              <WaitingRoom room={room} news={newsText} isSending={isSending} error={error} onLeave={goHome} />
            )}
            {screen === "choose" && game && (
              <ChooseScreen
                characters={game.characters}
                picked={picked}
                hasChosen={hasChosen}
                room={room}
                news={lastNews}
                isBlocked={isBlocked}
                isSending={isSending}
                error={error}
                onPick={pickCharacter}
                onConfirm={(character) => void act({ type: "choose", character })}
                onStart={() => void start()}
                onHome={goHome}
              />
            )}
            {screen === "game" && game && (
              <GameScreen
                game={game}
                news={news}
                isSmall={isSmall}
                isChatOpen={isChatOpen}
                isBlocked={isBlocked}
                isLost={isLost}
                error={error}
                reports={reports}
                onAct={act}
                onChooseRival={chooseRival}
                onMovedOn={sayMovedOn}
                onForgetError={forgetError}
                onChatOpen={(isOpen) => setChatOpenIn(isOpen ? game.id : "")}
                onTryAgain={session.watchAgain}
                onLeave={session.goHome}
              />
            )}
            {screen === "call" && game && (
              <CallScreen
                game={game}
                news={news}
                isSmall={isSmall}
                isBlocked={isBlocked}
                isLost={isLost}
                error={error}
                onAct={act}
                onForgetError={forgetError}
              />
            )}
            {screen === "ending" && game?.summary && (
              <EndingScreen
                game={game}
                summary={game.summary}
                isEntering={isEntering}
                error={room ? (error ?? (isLost && isSmall ? "connection.lost" : null)) : entryError}
                reports={reports}
                isClosed={closed !== null}
                isBlocked={isBlocked || isEntering}
                isLost={isLost}
                // The same rival. The simple one may have taken over from the AI.
                onAgain={() => askForGame(game.hasAiAnswers ? "ai" : "simple")}
                rematch={
                  room && (
                    <Rematch
                      room={room}
                      gameId={game.id}
                      friend={shown.friend}
                      news={lastNews}
                      closed={closed}
                      isBlocked={isBlocked}
                      onRematch={() => {
                        setShown(goOn);
                        void rematch();
                      }}
                      onGoOn={() => setShown(goOn)}
                    />
                  )
                }
                isLeaving={room !== null && isSending}
                onHome={goHome}
              />
            )}
          </div>
          {asked?.about === "ai" && (
            <AboutAiDialog
              onGoOn={() => {
                rememberAboutAi();
                askForGame("ai", true);
              }}
              onPlaySimple={() => askForGame("simple")}
              onClose={() => setAsked(null)}
            />
          )}
          {asked?.about === "losing" && losing !== null && (
            <ReplaceDialog losing={losing} onConfirm={() => newGame(asked.opponent)} onClose={() => setAsked(null)} />
          )}
          {entering.status === "withoutAi" && entering !== dismissed && (
            <NoAiDialog
              reason={entering.code}
              isAccount={account.isAccount}
              onSignIn={
                account.canSignIn
                  ? () => {
                      forgetRefusal();
                      account.open("signIn");
                    }
                  : null
              }
              onPlaySimple={() => newGame("simple")}
              onClose={forgetRefusal}
            />
          )}
          {account.dialog === "signIn" && me?.ok && (
            <SignInDialog session={session} ways={me.value.signIn} whyNot={account.whyNot} onClose={account.close} />
          )}
          {account.dialog === "account" && me?.ok && (
            <AccountDialog session={session} account={me.value} onEnd={account.end} onClose={account.close} />
          )}
          {roomForm}
        </FriendName>
      </ServerNow>
    </I18nextProvider>
  );
}
