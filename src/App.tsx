import { GameApp } from "./app/GameApp";
import { createAvatarAdapter } from "./characters";
import { createI18n, detectLanguage } from "./i18n";
import { createScriptedRival } from "./rival";
import { createGameSession } from "./session";

const language = detectLanguage();
const i18n = createI18n(language);
const session = createGameSession({
  adapter: createAvatarAdapter(),
  rival: createScriptedRival(),
  language,
});

/** The real pieces of the game. Another rival or character set goes here. */
const App = () => <GameApp session={session} i18n={i18n} />;

export default App;
