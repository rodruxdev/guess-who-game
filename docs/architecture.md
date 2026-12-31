# Architecture

How the game is built and which patterns it uses. The game is only a frontend, with a scripted rival. The [server](#server) exists, but it doesn't run games yet.

## The main idea

The rules of the game don't know that a screen exists. The screen doesn't decide the rules, and it never receives the rival's character before the end.
A layer in between, the **session**, connects them.

## Packages

One repository with three private npm packages. `npm ci` links them to each other.

| Package | What it has |
|---|---|
| `packages/core` | The rules, the characters, the rival and the messages between the browser and the server. It works without a browser, so a server can use it too. |
| `apps/web` | The web app: screens, board, texts and session, with its browser tests |
| `apps/server` | The server. It only answers `/health` for now. |

The apps import the core by its name, such as `@whox-that/core/game`, and never import each other. The list `exports` in `packages/core/package.json` has everything that others can import.

The core has no build of its own. Vite, Vitest and TypeScript read its source files.

## Modules

An arrow means "imports from". Two things are left out to keep it readable: `app` also uses types from `characters`, and every folder except `scene` can import `shared`.

```mermaid
graph TD
  subgraph web["apps/web"]
    main["main.tsx + App.tsx<br/>puts the pieces together"]
    app["app<br/>screens and chat"]
    scene["scene<br/>3D board"]
    i18n["i18n<br/>ES, PT, EN"]
    session["session<br/>runs one game"]
  end
  subgraph core["packages/core"]
    protocol["protocol<br/>messages with the server"]
    rival["rival<br/>the opponent"]
    characters["characters<br/>who is on the cards"]
    game["game<br/>rules"]
  end

  main --> app
  main --> session
  main --> rival
  main --> characters
  main --> i18n
  app --> scene
  app --> i18n
  app -. "types only" .-> session
  session --> game
  session --> rival
  session --> characters
  rival --> game
  rival --> characters
  protocol --> game
  protocol --> characters
  app -- "limits and types" --> game
```

In `packages/core/src`:

| Folder | What it does | Start reading at |
|---|---|---|
| `game` | Rules: turns, answers, guesses, endings. Plain TypeScript; its only package is zod. | `applyAction.ts` |
| `characters` | One common character format, the draw of 24, and the adapter for the current API. | `character.ts`, `adapter.ts` |
| `rival` | What any opponent must do (`Rival`), and the scripted one. | `rival.ts` |
| `protocol` | Every message between the browser and the server. Nothing uses it yet. | `sockets.ts`, `http.ts` |
| `shared` | What several folders use: the list of languages and how to compare words. | `index.ts` |

In `apps/web/src`:

| Folder | What it does | Start reading at |
|---|---|---|
| `session` | Runs a game: draws cards, calls the rival, keeps the chat, saves and resumes. | `gameSession.ts` |
| `app` | React screens. It only draws what the session gives it. | `GameApp.tsx` |
| `scene` | The 3D board and the flat one for devices without 3D. Knows cards and positions, not rules. | `BoardScene.tsx` |
| `i18n` | Texts and language detection. | `index.ts` |

There are no circular imports. `scene` doesn't import any other folder, and `game` only imports `shared`.

**ESLint enforces these borders** (`eslint.config.js`). Lint fails if:

- A folder imports one it shouldn't, or reaches inside another folder instead of using its `index.ts`.
- The core imports from an app, or an app imports the other one.
- An app imports the core with a path instead of its name.
- The core or `session` uses the browser. The only exception is where the session saves the game.
- A folder of the server that isn't `data` imports `redis`, or a file that isn't `main.ts` or `config.ts` uses `process.env`.

`scene` has four groups. Each one imports only from the ones after it:

| Group | What it has |
|---|---|
| `flat` | The board without 3D and the list of cards |
| `engine` | Everything that moves: the canvas, camera, layout, cards and terrace |
| `paint` | Drawings, textures and colors |
| `symbols` | The four element symbols and their files |

The rest of the app imports `scene/index.ts`, or `scene/light.ts` when it must not load three.js.

Inside `session` and `app`, these files hold the main jobs:

| File | Its job |
|---|---|
| `session/gameSession.ts` | The life of a game: start, resume, save and leave |
| `session/rivalTurn.ts` | Everything the rival does, including trying again |
| `session/nextCards.ts` | Draws the next cards, with their pictures |
| `app/GameScreen.tsx` | Connects the session with the screen |
| `app/stepActions.ts` | Which buttons each step offers, for every screen size |
| `app/useGameFocus.ts` | Where the keyboard focus goes |
| `app/OneTab.tsx` | Lets only one tab of the browser play |

## What happens when you ask a question

```mermaid
sequenceDiagram
  actor You
  participant Screen as app (GameScreen)
  participant Session as session
  participant Rules as game (applyAction)
  participant Rival as rival

  You->>Screen: "Do they have a beard?"
  Screen->>Session: act(ask)
  Session->>Rules: is this allowed now?
  Rules-->>Session: yes, or a rejection with a reason
  Session-->>Screen: new snapshot: message shown, rival typing
  Session->>Rival: answer(only what the rival may see)
  Rival-->>Session: an answer, checked before it is used
  Session->>Rules: apply the question and the answer
  Session-->>Screen: new snapshot: answer shown
```

Every change follows the same path: **action, rules, new state, new snapshot, new screen**. Nothing changes the state in any other way.

## Server

`apps/server` is a Node process with Fastify. In `apps/server/src`:

| Place | What it does |
|---|---|
| `main.ts` | Puts the pieces together and listens. It is the only file that picks the real ones. |
| `config.ts` | Checks the variables of the environment. If one is wrong, the server doesn't start and says its name, never its value. |
| `stop.ts` | Closes everything in order when the server must stop |
| `http` | Creates the Fastify app from what it receives: `/health` and the logs |
| `data` | The connection with Redis. The only folder that knows it. |

**Build.** Vite puts the server and the parts of the core that it uses in one file, `dist/main.js`, because Node can't run the source files of the core. The npm packages stay outside that file.

**`GET /health`** answers 200 when Redis works. If not, it answers 503 with the name of the part that fails. It waits 1 second at most, also when Redis hangs. The server can start before Redis, and connects again by itself. It also checks the connection every 5 seconds, because Redis can disappear without closing it.

**Stopping.** After SIGTERM or Ctrl+C, the server takes no new requests and cuts the connections that haven't sent a complete one. It gives the others 5 seconds to get their answer, and Redis 1 second to close. Then it exits with 0. It exits with 1 only if something fails or takes more than 10 seconds.

**Logs** are JSON lines in the standard output, one for each request: method, route, status and time. The route is the pattern, such as `/api/rooms/:code`, because the code of a room is private. An error only shows its type, its code and where it happened. Its text could repeat what a person wrote. `/health` has a line only when it fails.

**Images.** The one of the server has Node, `dist/main.js` and the packages it needs. It has no shell and no npm, and runs without administrator rights. `apps/web/Dockerfile` serves the built web app with nginx. `compose.yaml` starts both with Redis. The three containers can't write on their disk or get more permissions.

## AI rival

`apps/server/src/ai` has `createOpenAiRival`, a `Rival` that thinks with OpenAI. The server doesn't use it yet. Only this folder can import `openai`, and lint enforces it.

| File | Its job |
|---|---|
| `openAiRival.ts` | The three methods of `Rival` |
| `prompts.ts` | All the text that tells the model what to do, with its version |
| `history.ts` | What each job receives of the game |
| `replies.ts` | The schemas that the model must follow |
| `openAi.ts` | Sends the request, and turns its result into numbers and codes |
| `prices.ts` | The price of each model. A model without a price can't be used. |

**What each job receives.** The two jobs have separate prompts:

| Job | It receives | It returns |
|---|---|---|
| `answer` | Its own character and the whole chat | An answer, "I don't know", a request for a clearer question, or that the message is invalid |
| `playTurn` and `findMismatches` | The 24 characters, its own questions and their answers | A question, or the characters that each answer rules out |

- **OpenAI never knows which character is yours.** After the end, `findMismatches` asks which characters each answer rules out. The code then looks for yours in that list.
- **Your texts are data.** They go as JSON in a separate message, and never inside the instructions.
- **The code moves the cards.** The model checks all the characters against all the answers each time. The code keeps up the ones that contradict the fewest answers, and guesses when one is left. So a wrong answer can't rule out everybody. A reply that leaves out an answer, or has it twice, isn't used.
- **Names.** If an answer has the name of its own character, or a question has the name of any of the 24, the rival asks the model once more and says what was wrong. The second time it fails.
- **Level.** With `names`, the model only receives the names of the characters and of the series. With `facts`, also our 12 facts for each one, without the unknown ones.

**Failures and numbers.** The rival doesn't try again after a failure, because whoever uses it decides that. After each request it reports the job, the model, the version of the prompt, the time, the tokens, the cost and a code, such as `ok` or `timeout`. It never reports a text, because the errors of OpenAI can repeat what we sent. `store` is off, but OpenAI can still keep the texts for up to 30 days to detect abuse.

**Cost.** Each request also reports the most it can cost, `mostUsd`: a token for each byte that we send, because a token is never shorter, and the whole limit of output tokens. Sometimes OpenAI doesn't say what it charged, such as when the connection is lost. Then the cost is `null`, and whoever counts the money must take `mostUsd`. Only an error that OpenAI answers costs nothing. If one detail of the tokens is missing, it counts at the highest price.

**Evals.** `npm run evals` is in `apps/server/evals`. Vite builds it as it builds the server, in a file of its own. It measures two things:

- **Questions.** Each one is the first of a game, and has the answer we expect. The model also returns if it means yes, no or something else, and the evals compare that value.
- **Games.** The scripted rival plays your side and answers from our facts. The evals count who wins, the cards lowered by mistake and the failures. The characters are the same in every run.

Before each request, the evals check that the limit has room for the most it can cost, together with the ones that are still running. So they can stop a little early, but they don't go over it. `npm test` runs all of this with a fake OpenAI.

## Patterns

**One source for the numbers** (`game/limits.ts`).
The rules, the saved game, the rival and the texts all take the limits of the game from there.

**State machine with a reducer** (`game/applyAction.ts`).
The game is always in one phase: choosing, asking, answering, reviewing, lowering or ended. Call mode has no turns, so a single phase, calling, replaces the four in the middle. An AI game starts by itself once both sides have chosen. A game between people waits for the action `start`. `applyAction` receives the state and an action, and returns either a new state or a rejection. It is like a `useReducer`, but outside React, so it can be tested without a screen.

**View projection** (`game/view.ts`).
The full state includes both hidden characters. Nobody receives it. `viewFor(state, side)` builds what one side may see, field by field. Tests search the views for leaks. In a game between people, the second person is `rival` in the state but `player` on their own screen, so `game/sides.ts` turns their view and their summary around. The saved game is the exception: it stays in the browser with the whole state, so a curious player could find the character there.

**Ports and adapters** (`characters/adapter.ts`, `rival/rival.ts`).
The game depends on an interface, not on a specific API or AI. A series of characters is a `CharacterSetAdapter`, and an opponent is a `Rival`. The app has one of each.

**External store** (`session/gameSession.ts`).
The session keeps the state outside React and exposes `subscribe` and `getSnapshot`. React reads it with `useSyncExternalStore`, so no state library is needed.

**Validation at the borders** (zod).
Data from outside is checked before use: the API, the rival's replies, the saved game and what the player sends. Player actions are checked inside the rules (`applyPlayerAction`).

**One description of every message** (`protocol`).
The browser and the server will talk in two ways. With HTTP, the browser asks for something and gets one reply. A socket is a connection that stays open, so the server can also send a message when nobody asked, such as when the rival moves a card.
Each message has a zod schema, and its TypeScript type comes from it, so both sides use the same one. A message with an unknown field is refused. So is a game that shows the rival's character before the end. The server will check everything it receives, and its tests will check everything it sends.

**Safe failures** (`session/types.ts`).
Every failure becomes a short code, such as `rival_timeout`. The code goes to one reporter in `App.tsx`, and never includes names, messages or the hidden character. If the rival takes more than 20 seconds, the player gets a retry button. If the app crashes, they get a page with a reload button.

**One tab at a time** (`app/useOnlyTab.ts`).
All tabs share one saved game, so only one can play. The browser gives a lock to one tab (Web Locks), and the others show a message with a "Play here" button. When a tab loses the lock, its session closes and the game stays saved. When the playing tab closes, a waiting one goes on. Without https, browsers don't offer locks, and then every tab can play.

**Dependency injection.**
Time, randomness, storage and the rival are passed in. Tests can replay the same game with a fixed seed. `App.tsx` is the only place that picks the real pieces.

**Declarative shell, imperative core** (`scene`).
`BoardScene` is a normal React component with props. Inside, a class (`engine/stage.ts`) moves the cards directly, because updating React on every frame would be too slow.

**Loading and fallback.**
The 3D code loads after the first screen. Without WebGL, the same props go to a flat board.

## Tests

`npm test` runs the tests of the three packages. `npm run test:server` and `npm run test:e2e` run the ones that need Docker or a browser.

| Where | What it checks |
|---|---|
| `packages/core/src` | The rules, the characters, the rival and the messages. They run in Node, without a browser. |
| `apps/web/src/session` | How a game runs, is saved and is resumed. They also run in Node. |
| `apps/web/src` | The texts and the calculations of the board, in a simulated browser. |
| `apps/web/src/app/*.test.tsx` | The screens and dialogs, with the flat board. |
| `apps/server/src` | The variables, `/health`, the logs and stopping, without Redis. |
| `apps/server/test` | The built server as a real process, with a real Redis that stops, hangs and returns. |
| `apps/web/e2e` | Three tests in a real browser, with the built game, the 3D board and the real rival: a turn with the mouse, a phone with reload and a second tab, and a whole game with the keyboard. They also check accessibility. |
