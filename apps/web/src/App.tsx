import { useState } from "react";
import { ErrorBoundary, GameApp, OneTab } from "./app";
import { createAvatarAdapter } from "@whox-that/core/characters";
import { createI18n, detectLanguage } from "./i18n";
import { createGameSession, type ErrorReport } from "./session";

/** The only place where failures are told to someone. A real service goes here. */
const reportError = ({ code, message }: ErrorReport): void =>
  console.error(`Game error: ${code}${message ? ` (${message})` : ""}`);

/** The real pieces of the game. */
const createPieces = () => ({
  session: createGameSession({ adapter: createAvatarAdapter(), onError: reportError }),
  i18n: createI18n(detectLanguage()),
});

/** Creates the pieces inside the boundary, so it also covers one that can't start. */
function Game() {
  const [{ session, i18n }] = useState(createPieces);
  return <GameApp session={session} i18n={i18n} />;
}

const App = () => (
  <ErrorBoundary onError={reportError}>
    <OneTab>
      <Game />
    </OneTab>
  </ErrorBoundary>
);

export default App;
