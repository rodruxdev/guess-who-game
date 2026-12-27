# Architecture

How the game is built today, which patterns it uses, and what to improve before adding the backend.
Written on 2026-12-27, when the app was only a frontend with a scripted rival.

## The main idea

The rules of the game don't know that a screen exists. The screen doesn't know the rules or the rival's character.
A layer in between, the **session**, connects them.

This is why the scripted rival can be replaced by a real AI, and why the rules can later run on a server.

## Modules

An arrow means "imports from". `app` also uses types from `game`, `rival` and `characters`, left out here to keep it readable.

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
  rival -. "types only" .-> characters
  i18n -. "types only" .-> rival
```

| Folder | What it does | Start reading at |
|---|---|---|
| `src/game` | Rules: turns, answers, guesses, endings. Plain TypeScript, imports nothing. | `applyAction.ts` |
| `src/characters` | One common character format, the draw of 24, and the adapter for the current API. | `character.ts`, `adapter.ts` |
| `src/rival` | What any opponent must do (`Rival`), and the scripted one. | `rival.ts` |
| `src/session` | Runs a game: draws cards, calls the rival, keeps the chat, saves and resumes. | `gameSession.ts` |
| `src/app` | React screens. It only draws what the session gives it. | `GameApp.tsx` |
| `src/scene` | The 3D board and the flat one for devices without 3D. Knows cards and positions, not rules. | `BoardScene.tsx` |
| `src/i18n` | Texts and language detection. | `index.ts` |

There are no circular imports. `game` and `scene` don't import any other folder.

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

**State machine with a reducer** (`game/applyAction.ts`).
The game is always in one phase: choosing, asking, answering, reviewing, lowering or ended. `applyAction` receives the state and an action, and returns either a new state or a rejection. It is like a `useReducer`, but outside React, so it is easy to test and can run on a server.

**View projection** (`game/view.ts`).
The full state includes both hidden characters. Nobody receives it. `viewFor(state, side)` builds what one side may see, field by field. This is what prevents cheating, and tests search the views for leaks.

**Ports and adapters** (`characters/adapter.ts`, `rival/rival.ts`).
The game depends on an interface, not on a specific API or AI. A new series is a new `CharacterSetAdapter`. A real AI is a new `Rival`.

**External store** (`session/gameSession.ts`).
The session keeps the state outside React and exposes `subscribe` and `getSnapshot`. React reads it with `useSyncExternalStore`, so no state library is needed.

**Validation at the borders** (zod).
Data from outside is checked before use: the API, the rival's replies and the saved game.

**Dependency injection.**
Time, randomness, storage and the rival are passed in. Tests can replay the same game with a fixed seed. `App.tsx` is the only place that picks the real pieces.

**Declarative shell, imperative core** (`scene`).
`BoardScene` is a normal React component with props. Inside, a class (`stage.ts`) moves the cards directly, because updating React on every frame would be too slow.

**Loading and fallback.**
The 3D code loads after the first screen. Without WebGL, the same props go to a flat board.

## What to keep

- The rules without dependencies, and their test of 300 random games.
- `viewFor` as the only way to show a game to a side.
- `askRival` as the only way to call a rival.
- Real buttons behind the 3D board, for keyboards and screen readers.

## What to improve

Sizes are rough: small is one short pull request, large is several.

### Before the backend

These get in the way of friend rooms and the real AI.

| # | Problem | Why it matters | Suggested change | Size |
|---|---|---|---|---|
| 1 | The session only works inside one browser. `act` returns its result immediately, a rival is always required, and the mode is fixed to `ai` (`gameSession.ts`). | A server answers later, or not at all. A friend isn't a `Rival`. | Keep the `GameSession` interface, let actions finish later, and write two versions: local and remote. | Large |
| 2 | The screens assume that you are always `player` (`step.ts`, `EndingScreen.tsx`, `messageText.ts`). | In a friend room, the second person would see everything reversed. | Let the server send each person a view in which they are `player`. The screens stay almost the same. | Medium |
| 3 | Actions have types but aren't checked when the game runs (`applyAction.ts`). The 200-character limit exists only in the text field. | Anyone can send anything to a server. | One zod schema for actions, with length limits, used by both sides. | Small |
| 4 | A call to the rival has no time limit (`rival.ts`). | If the AI service hangs, the player sees "typing" until they leave. | Stop waiting after some seconds and show the retry button that already exists. | Small |
| 5 | Errors are dropped without a trace (`gameSession.ts`, `rival.ts`), and only the board has an error screen. | A bug looks the same as an outage, and an error outside the board leaves a blank page. | Report a safe error code, and add an error screen for the whole app. | Small |

### Code

| # | Problem | Suggested change | Size |
|---|---|---|---|
| 6 | `createGameSession` is one function of about 330 lines that handles the cards, pictures, rival, saves and game life. | Move the card drawing and the rival's turn into their own files. | Medium |
| 7 | `GameScreen.tsx` has 473 lines: focus, keyboard, drafts, dialogs, unread messages and two button layouts. Timers, mute and report would end up here too. | Extract the focus logic into a hook, and the step buttons and dialogs into components. | Medium |
| 8 | Shared things live in the wrong place. `Language` and `namesFor` are inside `rival`, but everyone uses them. | Move `Language` to a shared file and `namesFor` to `characters`. | Small |
| 9 | Numbers are repeated. "24 cards" is defined in several files, and "10 unknown answers" is in the rules, the ending screen and the texts. | Export the limits from `game` and use them everywhere. | Small |
| 10 | The old app left `services/getCharacters.ts`, `constants.ts` and axios, used in one place. | Use `fetch` inside the adapter and delete the three. | Small |

### Tests

| # | Problem | Suggested change | Size |
|---|---|---|---|
| 11 | No automated test opens the 3D board. Its calculations are tested, but the app tests use the flat board. | One browser test that plays a full turn on the real board. | Medium |
| 12 | Accessibility was checked by hand and with component tests only. | Add an automatic accessibility check to that browser test. | Small |

### Can wait

- **Saved games:** if their format changes, an unfinished game is deleted. This matters less once the server stores the games.
- **The scripted rival's vocabulary** is written for this series. Improving it isn't worth it if the real AI replaces it.

## Directory structure

### Small changes now

- **Enforce the borders.** Nothing stops `game` from importing React today. ESLint's own `no-restricted-imports` rule can prevent it without a new package.
- **Group `src/scene`.** It has more than 30 files in one folder. Suggested groups: `engine` (movement, camera, layout), `paint` (drawings and textures), `flat` (the board without 3D) and `symbols`.
- **Rename repeated names.** `Board` and `Stage` exist in both `app` and `scene` with different meanings.
- **Rename what still says "guess-who-game":** the storage keys and `package.json`. It is free now, because this version isn't published and nobody has a saved game.

### With the backend

`game` and `rival` can already run on a server. When it arrives, npm workspaces would let both apps share them:

```text
apps/
  web/          screens, 3D board, texts, local session
  server/       rooms, real AI, accounts, limits
packages/
  game/         rules and views
  characters/   format, adapters and the character list
  rival/        the Rival interface and the scripted one
```

Each package would have its own TypeScript settings. Without browser types in `game`, the compiler would reject any browser code there.

I wouldn't move the folders before the server exists. Until then it would add setup without solving a problem.

## Suggested order

1. Numbers 3, 4, 5, 8, 9 and 10: small, independent and useful in any case.
2. Number 11, so the bigger changes have a safety net.
3. Numbers 6 and 7.
4. Decide the hosting, then do 1 and 2 together with the server.
