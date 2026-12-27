# Architecture

How the game is built and which patterns it uses. The app is only a frontend, with a scripted rival.

## The main idea

The rules of the game don't know that a screen exists. The screen doesn't decide the rules, and it never receives the rival's character before the end.
A layer in between, the **session**, connects them.

## Modules

An arrow means "imports from". Two things are left out to keep it readable: `app` also uses types from `characters`, and every folder except `scene` can import `src/shared`.

```mermaid
graph TD
  main["main.tsx + App.tsx<br/>puts the pieces together"]
  app["app<br/>screens and chat"]
  scene["scene<br/>3D board"]
  i18n["i18n<br/>ES, PT, EN"]
  session["session<br/>runs one game"]
  rival["rival<br/>the opponent"]
  characters["characters<br/>who is on the cards"]
  game["game<br/>rules"]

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
  app -- "limits and types" --> game
```

| Folder | What it does | Start reading at |
|---|---|---|
| `src/game` | Rules: turns, answers, guesses, endings. Plain TypeScript; its only package is zod. | `applyAction.ts` |
| `src/characters` | One common character format, the draw of 24, and the adapter for the current API. | `character.ts`, `adapter.ts` |
| `src/rival` | What any opponent must do (`Rival`), and the scripted one. | `rival.ts` |
| `src/session` | Runs a game: draws cards, calls the rival, keeps the chat, saves and resumes. | `gameSession.ts` |
| `src/app` | React screens. It only draws what the session gives it. | `GameApp.tsx` |
| `src/scene` | The 3D board and the flat one for devices without 3D. Knows cards and positions, not rules. | `BoardScene.tsx` |
| `src/i18n` | Texts and language detection. | `index.ts` |
| `src/shared` | What several folders use: the list of languages and how to compare words. | `index.ts` |

There are no circular imports. `scene` doesn't import any other folder, and `game` only imports `shared`.

**ESLint enforces these borders** (`eslint.config.js`). Lint fails if a folder imports one it shouldn't, reaches inside another folder instead of using its `index.ts`, or uses the browser in `game`, `characters`, `rival`, `session` or `shared`. The only exception is where the session saves the game.

`src/scene` has four groups. Each one imports only from the ones after it:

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

## Patterns

**One source for the numbers** (`game/limits.ts`).
The rules, the saved game, the rival and the texts all take the limits of the game from there.

**State machine with a reducer** (`game/applyAction.ts`).
The game is always in one phase: choosing, asking, answering, reviewing, lowering or ended. `applyAction` receives the state and an action, and returns either a new state or a rejection. It is like a `useReducer`, but outside React, so it can be tested without a screen.

**View projection** (`game/view.ts`).
The full state includes both hidden characters. Nobody receives it. `viewFor(state, side)` builds what one side may see, field by field. Tests search the views for leaks. The saved game is the exception: it stays in the browser with the whole state, so a curious player could find the character there.

**Ports and adapters** (`characters/adapter.ts`, `rival/rival.ts`).
The game depends on an interface, not on a specific API or AI. A series of characters is a `CharacterSetAdapter`, and an opponent is a `Rival`. The app has one of each.

**External store** (`session/gameSession.ts`).
The session keeps the state outside React and exposes `subscribe` and `getSnapshot`. React reads it with `useSyncExternalStore`, so no state library is needed.

**Validation at the borders** (zod).
Data from outside is checked before use: the API, the rival's replies, the saved game and what the player sends. Player actions are checked inside the rules (`applyPlayerAction`).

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

| Where | What it checks |
|---|---|
| `src/**/*.test.ts` | The rules, the rival, the session and the calculations of the board, without a browser. |
| `src/app/*.test.tsx` | The screens and dialogs, with the flat board. |
| `e2e` | Three tests in a real browser, with the built game, the 3D board and the real rival: a turn with the mouse, a phone with reload and a second tab, and a whole game with the keyboard. They also check accessibility. |
