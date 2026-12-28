import { useState } from "react";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { GameApp } from "./app/GameApp";
import { createAvatarAdapter } from "./characters";
import { createI18n, detectLanguage } from "./i18n";
import { createScriptedRival } from "./rival";
import { createGameSession, type ErrorReport, hasUnfinishedGame } from "./session";

/** The only place where failures are told to someone. A real service goes here. */
const reportError = ({ code }: ErrorReport): void => console.error(`Game error: ${code}`);

/** The real pieces of the game. Another rival or character set goes here. */
function createPieces() {
  const language = detectLanguage();
  const session = createGameSession({
    adapter: createAvatarAdapter(),
    rival: createScriptedRival(),
    language,
    onError: reportError,
  });
  return { session, i18n: createI18n(language) };
}

/** Creates the pieces inside the boundary, so it also covers one that can't start. */
function Game() {
  const [{ session, i18n }] = useState(createPieces);
  return <GameApp session={session} i18n={i18n} />;
}

const App = () => (
  <ErrorBoundary onError={reportError} hasUnfinishedGame={hasUnfinishedGame}>
    <Game />
  </ErrorBoundary>
);

export default App;
