import type { i18n as I18n } from "i18next";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { I18nextProvider } from "react-i18next";
import { rememberLanguage } from "../i18n";
import type { FriendReason, GameSession, Opponent, SessionSnapshot } from "../session";
import type { Language, Nickname } from "@whox-that/core/shared";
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
import type { Losing } from "./ReplaceDialog";
import { useRoomLink } from "./roomCode";
import { Rematch } from "./Rematch";
import type { RoomEntry } from "./RoomForm";
import { goOn, HOME, nextShown, type Screen } from "./shown";
import { ServerNow } from "./timeLeft";
import { APP_TITLE } from "./title";
import { NOTICE_ID } from "./ui/SendButton";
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
  /** The person is reporting their friend and leaving. The end of the game isn't shown on the way home. */
  const [isLeaving, setLeaving] = useState(false);
  const shown = isLeaving && place !== null ? shownBefore : nextShown(shownBefore, snapshot);
  if (shown !== shownBefore) setShown(shown);
  const { screen, game, room, news } = shown;

  const [language, setLanguage] = useState(i18n.language as Language);
  const isSmall = useSmallScreen();
  const actions = useActions(session, snapshot);
  const { act, chooseRival, start, rematch, reportFriend, leaveRoom, isSending, error, sayMovedOn, forgetError } = actions;
  const reports = useReports(session, game);
  // These have the id of their game, because nothing chosen or opened in one stays for the next.
  const [pick, setPick] = useState({ gameId: "", character: "" });
  const [chatOpenIn, setChatOpenIn] = useState("");
  /** The server tells nobody about a report after the end, so only this page remembers it, while it is open. */
  const [reportedIn, setReportedIn] = useState("");
  const [form, setForm] = useState<{ type: "create" } | { type: "join"; code: string } | null>(null);
  /** The person has just reported their friend and come home. */
  const [hasReported, setReported] = useState(false);
  if (hasReported && screen !== "home") setReported(false);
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

  const forgetRefusal = () => setDismissed(entering);
  const showForm = (next: typeof form) => {
    forgetRefusal();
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
  const newGame = (opponent: Opponent) => void session.newGame(opponent, language);
  const enterRoom = async (enter: () => Promise<boolean>) => {
    if (await enter()) setForm(null);
  };
  /** In a room, the friend must know it. A game against a rival waits. */
  const goHome = () => (room ? void leaveRoom() : session.goHome());

  /** Whether the server has the report. */
  const report = async (reason: FriendReason | null): Promise<boolean> => {
    const { ok } = await reportFriend(reason);
    if (ok && game) setReportedIn(game.id);
    return ok;
  };
  const leaveAndReport = async (reason: FriendReason | null) => {
    setLeaving(true);
    if (await report(reason)) {
      await leaveRoom();
      // If it failed, nobody has to stay with who they have just reported. The home screen offers the room again.
      if (session.getSnapshot().place !== null) session.goHome();
      setReported(true);
    }
    setLeaving(false);
  };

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
      <CreateRoom
        entry={entry}
        language={language}
        onCreate={(settings) => void enterRoom(() => session.newRoom(settings))}
      />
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
                hasReported={hasReported}
                error={entryError}
                onLanguage={changeLanguage}
                onNewGame={newGame}
                onCreateRoom={() => showForm({ type: "create" })}
                onJoinRoom={(code) => showForm({ type: "join", code })}
                onResume={session.resume}
                onAskAgain={session.goHome}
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
                onLeaveAndReport={(reason) => void leaveAndReport(reason)}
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
                onLeaveAndReport={(reason) => void leaveAndReport(reason)}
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
                onAgain={() => newGame(game.hasAiAnswers ? "ai" : "simple")}
                rematch={
                  room && (
                    <Rematch
                      room={room}
                      gameId={game.id}
                      friend={shown.friend}
                      news={lastNews}
                      closed={closed}
                      isBlocked={isBlocked}
                      isLost={isLost}
                      isReported={reportedIn === game.id}
                      onReport={(reason) => void report(reason)}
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
          {entering.status === "withoutAi" && entering !== dismissed && (
            <NoAiDialog
              reason={entering.code}
              onPlaySimple={() => newGame("simple")}
              onClose={forgetRefusal}
            />
          )}
          {roomForm}
        </FriendName>
      </ServerNow>
    </I18nextProvider>
  );
}
