# Architecture

How the game is built and which patterns it uses. The [server](#server) runs every game, and the web app shows it. The screens have the games against the AI, against the simple rival and between two friends, also with a timer or on a call. The server can also have accounts, and the screens don't show them yet.

## The main idea

The rules of the game don't know that a screen exists, and only the server applies them. The browser sends what the person does, and draws the game that comes back. Only [a card that the person moves](#a-card-that-moves) is drawn before that. It never receives the rival's character before the end.
In the browser, a layer called the **session** talks with the server, and the screens only talk with the session.

## Packages

One repository with three private npm packages. `npm ci` links them to each other.

| Package | What it has |
|---|---|
| `packages/core` | The rules, the characters, the simple rival and the messages between the browser and the server. The server uses all of it, and the browser only some parts. |
| `apps/web` | The web app: screens, board, texts and session, with its browser tests |
| `apps/server` | The server. It runs games against the AI, against the simple rival and between friends, and saves them in Redis. What must last goes to SQLite. |

The apps import the core by its name, such as `@whox-that/core/game`, and never import each other. The list `exports` in `packages/core/package.json` has everything that others can import.

The core has no build of its own. Vite, Vitest and TypeScript read its source files.

## Modules

An arrow means "imports from". Two things are left out to keep it readable: `app` and `session` also use types from other folders of the core, and every folder except `scene` can import `shared`.

```mermaid
graph TD
  subgraph web["apps/web"]
    main["main.tsx + App.tsx<br/>puts the pieces together"]
    app["app<br/>screens and chat"]
    scene["scene<br/>3D board"]
    i18n["i18n<br/>ES, PT, EN"]
    session["session<br/>talks with the server"]
  end
  subgraph core["packages/core"]
    protocol["protocol<br/>messages with the server"]
    rival["rival<br/>the simple rival"]
    characters["characters<br/>who is on the cards"]
    game["game<br/>rules"]
  end
  server["apps/server"]

  main --> app
  main --> session
  main --> characters
  main --> i18n
  app --> scene
  app --> i18n
  app -. "types only" .-> session
  session --> protocol
  session --> characters
  server --> protocol
  server --> rival
  server --> game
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
| `characters` | One common character format, the draw of 24, the adapter for the current API, and what the data says about each character. | `character.ts`, `adapter.ts` |
| `rival` | What any opponent must do (`Rival`), and the simple one, which follows a script. Only the server uses it. | `rival.ts` |
| `protocol` | Every message between the browser and the server. | `sockets.ts`, `http.ts` |
| `shared` | What several folders use: the list of languages, [the ready-made questions](#ready-made-questions) and how to compare words. | `index.ts` |

In `apps/web/src`:

| Folder | What it does | Start reading at |
|---|---|---|
| `session` | Talks with the server, and keeps the last that arrived. | `gameSession.ts` |
| `app` | React screens. It only draws what the session gives it. | `GameApp.tsx` |
| `scene` | The 3D board and the flat one for devices without 3D. Knows cards and positions, not rules. | `BoardScene.tsx` |
| `i18n` | Texts and language detection. | `index.ts` |

There are no circular imports. `scene` doesn't import any other folder, and `game` only imports `shared`.

**ESLint enforces these borders** (`eslint.config.js`). Lint fails if:

- A folder imports one it shouldn't, or reaches inside another folder instead of using its `index.ts`.
- The core imports from an app, or an app imports the other one.
- An app imports the core with a path instead of its name.
- The core or `session` uses the browser. `session` can only use `fetch`, and tests give it another one.
- The web app imports the rival. Only its tests can, to have characters.
- In the server, a folder that isn't `data` imports `redis`, `drizzle-orm` or `@libsql/client`, one that isn't `sockets` imports `socket.io`, or one that isn't `players` imports `better-auth` or `nodemailer`. `data` can import only the adapter of Better Auth for Drizzle.
- In the web app, a folder that isn't `session` imports `socket.io-client`.
- `records`, `games` or `rooms` of the server import more than the core and parts of Node. `records` can also use zod, `games` can import `records`, and `rooms` can import the other two.
- In the server, a file that isn't `main.ts` or `config.ts` uses `process.env`.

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
| `session/gameSession.ts` | Puts the next four together, and gives the screens one snapshot |
| `session/requests.ts` | Every HTTP request to the server |
| `session/connection.ts` | The socket: watches a game or a room, and sends the actions |
| `session/cardMoves.ts` | Shows a card that the person moves [before the server answers](#a-card-that-moves) |
| `session/homeCards.ts` | The 24 cards that decorate the home screen, with their pictures |
| `app/GameApp.tsx` | Puts the screens together |
| `app/shown.ts` | Decides which screen to show, and notices what the friend does |
| `app/RoomForm.tsx` | The dialog to create a room or to join one |
| `app/StartGame.tsx`, `app/AwayNotice.tsx`, `app/Rematch.tsx` | What the friend is doing before the game, during it and after it |
| `app/GameScreen.tsx` | The chat and the buttons of a game |
| `app/CallScreen.tsx` | The same for a game on a call, which has no chat and no turns |
| `app/StepClock.tsx` | The countdown of a step, for the eyes and for a screen reader |
| `app/useActions.ts` | Sends what the person does, and keeps why the last action was refused |
| `app/refusals.ts` | The text of each refusal |
| `app/ReportFriendDialog.tsx` | Asks before a person reports their friend, during the game or after it |
| `app/friend.ts` | Puts the name of the friend in the texts |
| `app/timeLeft.ts` | Every countdown |
| `app/answers.ts` | Which messages are answers that can be reported |
| `app/stepActions.ts` | Which buttons each step offers, for every screen size |
| `app/useGameFocus.ts` | Where the keyboard focus goes |
| `app/OneTab.tsx` | Lets only one tab of the browser play |

## The web app and the server

The snapshot of the session is all that the screens know. `place`, `connection`, `room`, `game` and `closed` are what the socket said last, and the rest is for the home screen:

| Field | What it is |
|---|---|
| `place` | The game or the room that is on the screen. Null on the home screen. |
| `connection` | If something can be sent now: only when it is `connected` |
| `game`, `room` | The last messages that arrived, complete. Against a rival, `room` is null. In `game`, the cards that the person has just moved are already in their place. |
| `cardsBack` | The cards that went back, because the server refused them. A screen reader says it (`app/CardsBack.tsx`). |
| `clock` | What the session needs to know [the time of the server](#the-countdowns) |
| `closed` | Why the game can't go on here |
| `me` | The answer of `GET /api/me`, such as the unfinished game or the room to go back to, and the AI games that are left. The session asks again each time that the person goes home. |
| `entering` | If a new game or room is on its way, or why the server refused it. It is `withoutAi` when only the AI can't play. |
| `homeCards` | Only decoration. The server draws other cards for the game. |

**The browser decides nothing about the game.** It doesn't have the rules or the rival, it saves nothing, and it doesn't end a step. To know which buttons to show, `app/step.ts` reads the fields that the server has already worked out, such as `view.phase` and `view.toAct`.

**A card moves at the click**, and is [the only thing](#a-card-that-moves) that does. Everything else waits, because the server may refuse it for a reason that the page can't know. Its buttons wait for the reply before they can send something else.

**Nothing that the person wrote is lost.** The field is only emptied when the server accepts the text, and if it still has the same one.

**Leaving a game against a rival only closes the connection.** The message `leave` would lose the game. So "Leave" and closing the page send nothing, and the game waits in the server. [A room is different](#a-room-on-the-screens), because somebody else is there.

**A failure never throws an error.** `requests.ts` and `connection.ts` check everything that arrives, and give a code. `unreachable` is the only one that the server doesn't have. It means that nobody answered, so the server may have done it or not. Then the session asks again for what there is, and the next `game` shows it.

### A card that moves

A person can move their cards at any moment of the game, and nobody else moves them. So the server almost never refuses it, and the page shows it at once. The page still applies no rule: it only shows what the person has asked for.

`session/cardMoves.ts` has the cards that wait, and lays them over the last game of the server, which it never changes. The snapshot has the result. So the board, the number of cards up, the dialog to guess and a screen reader always say the same.

| What arrives | What happens to the card |
|---|---|
| `ok` | It stays until a `game` has it too. One from before the card can still be on its way, and the card would jump. |
| A `game` without the card | It stays, also if the turn has ended: the rules let a person move cards in any turn. |
| A refusal | Only that card goes back, and the page says why. If the person moved it twice, the last time wins. |
| Nothing, or the connection is lost | It stays until the server accepts [the connection](#when-the-connection-is-lost) again. The `game` that comes with it decides. |
| The end, another game, or `closed` | Nothing waits any more |

Each click is sent at once, so many cards can wait at the same time, and the server gets everything in the order of the person. The buttons don't wait for a card.

### When the connection is lost

```mermaid
stateDiagram-v2
  [*] --> connecting: watch a game
  connecting --> connected: the server accepts it
  connected --> lost: the socket closes, or nobody replies
  connecting --> lost
  lost --> connected: it opens again, and the server accepts the game
  connected --> closed: the server says why
```

While it is `lost`, Socket.IO tries again by itself. After each new connection, `connection.ts` asks for the same game, and a complete one arrives. It ignores a message that is older or of another game.

The screen keeps the board and the chat, and a line says that there is no connection. The buttons that send something do nothing meanwhile, but they keep the keyboard focus (`app/ui/SendButton.tsx`). A screen reader hears the line once, from one hidden place in `GameApp.tsx`.

When it is `closed`, a page explains it (`app/ClosedPage.tsx`):

| `closed` | What the page offers |
|---|---|
| `opened_elsewhere` | "Play here". It never connects by itself, or both places would take the game from each other forever. |
| `lost`, `game_not_found` | "Home". The server no longer has the game. |
| `room_closed`, `room_not_found` | "Home". Nobody used the room for 30 minutes. |
| `new_version` | "Reload the page". Something that arrived doesn't fit its schema, so the page and the server have different versions. |

The final screen stays in all these cases, because it needs nothing else from the server. After a game with a friend, a line on it says why there won't be another one.

### The AI on the screens

`game.rival.type` says who plays now, and it can change from `ai` to `simple` in the middle of a game. `view.mode` doesn't help, because it is `ai` for both. `game.hasAiAnswers` stays true after the change.

**Choosing the rival.** On the home screen, the orange button is the AI while `aiGamesLeft` is more than 0, and the simple rival if not. An unfinished game goes before both. The button of the AI always works, because only the server knows why it can't play. Then `app/NoAiDialog.tsx` says why and offers the simple rival. "Play again" asks for the AI if it played in that game, also if the simple rival took over.

**When the AI stops**, `app/step.ts` has two steps for it. The person can still move cards, and what they were writing stays:

| Step | When | The orange button |
|---|---|---|
| `stopped` | It failed three times | "Try again" |
| `resting` | It can't play until tomorrow, so asking it again would stop at once | "Go on with the simple rival" |

If the simple rival goes on, one line of the chat says it. The server has no message for that, so the line isn't there after a reload. But the top of the chat always says who plays.

**Reporting an answer.** Each answer of the rival to a question of the person has a small button, in the chat and in the history of the final screen. The history doesn't have the ids of the messages, so `app/answers.ts` finds them in the same way as the server. The server tells nobody what was reported, so the page only remembers it while it is open (`app/useReports.ts`).

**What happens with what you write** is a dialog of the home screen (`app/WritingDialog.tsx`). It tells in plain words what OpenAI receives and what we delete. If [what lasts](#what-lasts) changes, change it too.

### A room on the screens

`nextShown` of `app/shown.ts` decides the screen each time that something arrives:

| `room.state` | The screen |
|---|---|
| `waiting` | The code and the link of the room, and its settings (`app/WaitingRoom.tsx`) |
| `choosing` | `app/ChooseScreen.tsx`, with what the friend is doing (`app/StartGame.tsx`). Only the admin has the button to start. The settings are here too, because who joins hasn't seen them before. |
| `playing` | The same as against a rival, or [the one for a call](#a-game-on-a-call). The only ways out are to give up, or to [leave and report](#offensive-messages-and-reports). |
| `ended` | The final screen, with who wants to play again (`app/Rematch.tsx`) |

- **The final screen stays until the person wants something else.** If the friend leaves and somebody new joins, a new game arrives by itself. Then a line says who joined, and "Go on" goes to it. If the person had asked for a rematch and the friend accepts it, the new game comes at once.
- **The server doesn't say what the friend did**, only how the room is now. So `shown.ts` compares each `room` with the one before. That is how the page can say that the friend left, joined, went away or came back, and that [the time of somebody was over](#the-time-of-a-step). During a game, these are lines of the chat. The server has no message for them, so they aren't there after a reload.
- **The cards that the friend moves** can be seen on the board. `app/MovedCards.tsx` tells them to a screen reader, all together when the friend stops for a moment.
- **Leaving a room sends `leave`**, and the reply is enough to go home. Without a connection, it goes home anyway. Then the server still has the person there, and the home screen offers "Go back to the room". While playing, `leave` only gives up, so "Give up" sends the action `surrender`, which can never take the person out of the room.
- **Two people can act at the same moment.** The refusal shows its text and the buttons work again. "The game has already moved on" goes away in the next step where the person can act. An error such as `not_admin` or `not_available` goes away with the next message, which already shows the new situation. No error goes from one screen to the next (`app/useActions.ts`).

**The link** to a room is the address of the page and `#room=7KD2MX`. What goes after `#` never reaches a server or its logs. It opens the form with the code, also in the middle of a game, and never joins by itself, because joining ends the game that the person had. The page takes the code out of the address once it has read it, so a reload doesn't ask again (`app/roomCode.ts`).

**The name of the friend** comes from another person, so it is only text. A text about the rival can have another version that ends in `_friend`, with the name in it: `step.rivalThinks` is "The rival is choosing what to do", and `step.rivalThinks_friend` is "Ana is choosing what to do". `useGameTexts` of `app/friend.ts` chooses the right one. A friend without a name is "Guest". The nickname of the person stays in `localStorage`, to write it in the next form.

**Each person has the screens in their language**, but the chat has only one. "Yes" and "No" are sent in the language of the chat.

### A game on a call

Two friends who talk on a call don't need a chat. In this game, `view.phase` is always `calling`, `view.toAct` is null and `view.turn` means nothing. So it has a screen of its own, `app/CallScreen.tsx`, and nothing in `app/GameScreen.tsx` or `app/step.ts` knows about it.

- **It shows** the board, how many cards each one has up, the character of the person, and the guesses in order. There are two buttons, "Make a guess" and "Give up".
- **Nothing covers the board**, because there is no chat to open. On a portrait phone, the guesses are a short list under it. The list always has the same height, or each guess would move the cards under a thumb.
- **A wrong guess** is seen by both, and has no other cost. But [the server accepts 3 in 30 seconds](#limits), and then the page asks to wait. The dialog to guess says both things. The browser can't ask the server for that limit, so it has the same numbers in `app/GuessDialog.tsx`.
- **The timer and the language of the chat** aren't in the form to create this room (`app/CreateRoom.tsx`), because the game uses neither. The server refuses a call with a timer.
- **The final screen** has the guesses instead of the questions.
- **A report** works as in the other games, but there is nothing to read. So its dialog says that we don't hear the call.

### The countdowns

Every time from the server uses its own clock, and the clock of a computer can be wrong. So each message says when it was sent (`sentAt`), and `serverNow()` of the session counts from there with `performance.now()`, which only knows how long the page has been open.

`useSecondsLeft` of `app/timeLeft.ts` gives the seconds that are left. It only draws again the small component that uses it. A screen reader can find a countdown, but it never reads each second. At zero the countdown stops, and only the server decides what happens then. The page shows the button "Claim the win" by itself, because no message arrives at that moment.

### The time of a step

In a room with a timer, each step has its own time, such as asking, answering or lowering the cards. `view.deadline` says when it ends.

`app/StepClock.tsx` shows it next to the turn. In the last 15 seconds the text is another one, "Only 0:12 left", and stands out. So it doesn't depend on seeing a color. A screen reader hears how long there is when the step of the person starts, and once more at 15 seconds. It hears nothing about the time of the friend.

At zero the countdown stays at 0:00, and the person can still try to send something. The message of the server can take a second or two. Then the rules go on without who was late:

- Not asking or not answering is a **missed turn**. The server only says it with a number that grows, `missedTurns`. So `app/shown.ts` notices it, and the chat says "Your time is over" or "Ana's time is over". What the person was writing stays for their next turn.
- After the second one in a row, the friend can win, and `app/AwayNotice.tsx` tells both. The friend reads "Ana isn't playing. You can claim the win", with its button. Ana reads "You didn't play in time. Ben can claim the win now", until they ask, answer or do another step. Moving cards isn't enough. The final screen also tells this from a friend who went away.
- Not accepting an answer accepts it, and not lowering cards ends the turn. Nothing is missed, so the chat says nothing.

A guess is only for the turn when its dialog was opened. If the turn ends, the dialog closes and the page says that the game has moved on. The dialogs to give up and to report stay, because both are always possible.

On a small screen the chat may be closed. Then the line over the board says whose time was over, for 8 seconds or until the next action. It takes the place of what to do next, so nothing covers the cards or moves them.

### Offensive messages and reports

[The server](#offensive-messages-and-links) decides if a text of a game with a friend may be offensive. This is what the screens do with it.

**The warning.** After `may_be_offensive`, the friend has received nothing. A dialog keeps the action:

- "Change it" goes back to the field, which still has the text.
- "Send it anyway" repeats the same action with `sendAnyway`. The page never sends that from the start.
- If the step ends meanwhile, the dialog closes and the page says that the game has moved on. The text stays there for the next turn. `momentOf` of `app/step.ts` tells one step from another.

Only a question or an answer that the person writes can get it. The rules also accept a text in "Ask for a better answer" and "Ask for a clearer question", but those buttons send none.

**The alert** is under the text, in the same message, so a screen reader reads both (`markText` of `app/chat/messageText.ts`). It never hides the text. It has the button "Leave and report", which chooses the reason "Offensive messages". Who wrote it only sees "Sent with a warning". The history of the final screen has no marks, because the person has already seen them.

**Leaving and reporting** is in the menu too. `leaveAndReport` of `app/GameApp.tsx` does it in this order:

1. It sends `report`, which ends the game without a winner. If that fails, the person is still in the game and reads why.
2. After the `ok`, it leaves the room and goes home, which says thank you once. If only leaving fails, it goes home anyway, and the home screen offers the room again. Nobody has to stay with who they have just reported.

The screen doesn't change between both, so the end of the game isn't seen on the way home.

**After the end**, "Report Ana" is on the final screen (`app/Rematch.tsx`), so nobody avoids a report by giving up first. The result stays the same. When somebody else joins, the button goes away, because the server no longer has that game.

**Who was reported reads it** on the final screen: their friend reported them and left the game, and we are sorry that it ended this way. The text doesn't say that they did something wrong, because nobody has checked the report. It never tells the reason, or that we can read their messages. `result.reportedBy` says which side did it, so the right person reads it, also after a reload. Who reported only reads that the game ended without a winner.

**A report after the end is silent.** It doesn't end the game, so nothing changes for the other person, and nobody tells them. The page of who reported remembers it while it is open, and shows "Reported" instead of the button.

## What happens when you ask a question

```mermaid
sequenceDiagram
  actor You
  participant Screen as app (GameScreen)
  participant Session as session
  participant Server as server
  participant Rival as rival

  You->>Screen: "Do they have a beard?"
  Screen->>Session: act(ask)
  Session->>Server: act
  Note over Server: the rules accept it
  Server-->>Session: game: your question, and the rival is typing
  Session-->>Screen: new snapshot
  Server-->>Session: the reply: ok
  Note over Screen: only now the field is empty
  Server->>Rival: answer(only what the rival may see)
  Rival-->>Server: an answer, checked before it is used
  Server-->>Session: game: the answer
  Session-->>Screen: new snapshot
```

The reply and the `game` can arrive in any order. Every change follows the same path: **action, server, new `game`, new snapshot, new screen**. Nothing changes the game in any other way.

## Server

`apps/server` is a Node process with Fastify and Socket.IO. It runs complete games against the AI or the simple rival, and rooms where two friends play, with the rules of the core. The simple rival is the one that follows a script.

Three ideas help to read the rest:

- **Redis** is a small database that lives in memory. The games in progress are there and not inside the server, so a server can stop and another one goes on with its games. That is how a game survives an update.
- **SQLite** is a database that is a file. It has what must last after a game. On a computer it is one file, and online it can be a hosted one with an address.
- **A socket** is a connection that stays open, so the server can send a message when nobody asked for it. Socket.IO adds what a plain one doesn't have: it connects again by itself, and it can reply to a message.

In `apps/server/src`:

| Place | What it does | Start reading at |
|---|---|---|
| `games` | Runs a game against the rival: loads it, applies the rules, saves it and plays the rival's turn. `match.ts` and `sides.ts` have what every game needs, also between friends. It receives everything else: where the games are, the simple rival, the AI and its budget, the clock and the random numbers. | `games.ts`, `rivalWork.ts` |
| `rooms` | Runs a friend room and its game. `room.ts` has the rules of a room, as functions that only turn one room into the next one. `rooms.ts` loads it, applies them and saves it. | `room.ts` |
| `records` | What is kept of a game that has ended, and of a report. It encrypts the reports, and takes everything to SQLite. It receives both databases as interfaces. `people.ts` tells an account from a guest by the id. | `entries.ts`, `recorder.ts` |
| `data` | Everything about Redis and SQLite. The only folder that knows them. Games and rooms are saved in Redis in the same way, by `saved.ts`. SQLite has `tables.ts`, `accountTables.ts` and `archive.ts`. | `saved.ts`, `archive.ts` |
| `sockets` | Socket.IO: who is connected here, which game or room they watch, and how much they send | `sockets.ts` |
| `http` | The Fastify app: its routes, the limits of the requests and of the [AI games](#ai-games-of-each-person), the format of the errors and the logs | `app.ts` |
| `ai` | Everything about OpenAI, and the only folder that knows it. It has the [rival](#ai-rival) and the check of offensive messages. | `openAiRival.ts`, `moderator.ts` |
| `players` | Says [who is asking](#who-is-asking): a guest, or a person with an account. The only folder that knows Better Auth and sends emails. | `players.ts`, `accounts.ts` |
| `monitoring` | Measures the other parts from outside, and sends it to Grafana. The only folder that knows OpenTelemetry. The [section below](#monitoring) explains it. | `numbers.ts`, `monitoring.ts` |
| `main.ts` | Puts the pieces together and listens. It is the only file that picks the real ones. | |
| `config.ts` | Checks the variables of the environment. If one is wrong, the server doesn't start and says its name, never its value. | |
| `stop.ts` | Closes everything in order when the server must stop | |

### A question, with two servers

Any number of servers can share one Redis. Here you ask in server A, lose the connection and come back in server B.

```mermaid
sequenceDiagram
  actor You
  participant A as server A
  participant Redis
  participant B as server B

  You->>A: act (ask, "Do they have a beard?")
  A->>Redis: load the game
  Redis-->>A: version 7
  Note over A: the rules accept the question
  A->>Redis: save version 8, only if 7 is still the last one
  A-->>You: accepted
  Redis-->>A: this game changed
  Redis-->>B: this game changed
  A-->>You: game: version 8, the rival is typing
  Note over A: the rival thinks
  You--xA: the connection drops
  You->>B: connect again, and watch
  B->>Redis: load the game
  B-->>You: game: version 8, complete
  A->>Redis: save version 9, with the answer
  Redis-->>A: this game changed
  Redis-->>B: this game changed
  B-->>You: game: version 9
```

All of this is the same for a room, except the rival's turn.

**Saving.** Each game is one text in Redis, with a version that grows by one. Each save says which version it started from. If another change came first, the server loads the game again and repeats the action, 5 times at most. The check, the save, the changes in the pending work and the announcement are one script, and Redis does nothing else in the middle of a script. So there is never a half-saved game.

**Announcements.** After each save, Redis tells every server which game or room changed. Each server loads it and sends the complete view to its own connections that watch it. It is a few KB, and whoever comes back after losing the connection receives the same message. Redis doesn't repeat an announcement, so a server that loses Redis sends everything again when it comes back.

**The rival's turn.** The server that saves your action also starts the rival. What you write waits with the game until the rival says if it is a valid message. You can move cards meanwhile. The rival's reply is applied to the newest version of the game, and only if the game still waits for that reply. If the rival fails, the server asks it again after 1 second and after 3 more. Then it leaves the game as it was, and tries again when you act or watch. The AI [does something else](#games-against-the-ai).

**Pending work** is what a server has to do later, such as the rival's turn or the end of the 24 hours. It is a list in Redis: what to do, in which game and when. Every second, each server takes what is due, and nobody else gets that work for 25 seconds. The rival has 20 seconds at most, so this is enough. If the server dies, another one takes the work afterwards. When two servers do the same work anyway, the check of the version drops the second result. Rooms have a list of their own, with 10 seconds, because nothing there waits for a rival.

**The end of a game.** An unfinished game is a draw: after 24 hours without an action, or when the person starts another game or enters a room. The message `leave` gives up, which is a loss. Somebody who is losing can avoid it by starting another game, and we accept that, because the totals are only for themselves. Redis deletes a game 1 hour after its end, which is enough for a rematch or a last look. If no server ended it, Redis deletes it 10 minutes after those 24 hours.

A game where the person hasn't chosen a character ends after only 30 minutes, because anybody can create many of them. It is also a draw, but it isn't kept as a finished game and no total counts it. Redis deletes it 1 minute after its end.

**Another format.** During an update, the old and the new version of the server run at the same time. Each one only reads the games and rooms with its own number (`GAME_FORMAT` and `ROOM_FORMAT`). It leaves the others alone and answers as if they didn't exist, because the other version still needs them.

**One connection for each person.** A new connection is announced to every server. The one that has the old connection sends it `closed` and cuts it. A connection keeps the person who opened it. So after signing in or out, the browser has to connect again.

**Messages and errors.** A schema of `protocol` checks each thing that arrives, and 16 KB is the maximum. An error is only a code, also for an unknown address, broken JSON or a failure inside the server. What a game or a room doesn't have, such as a rematch before the end, answers `not_available`. The [messages](#messages) are below.

**Pictures.** The server asks for the links of all the characters when it starts, and keeps them in memory. No game waits for them: a card without a link shows the name. If some didn't arrive, it tries again 10 minutes later, at the next new game.

### Who is asking

Every request and every connection comes from a **person**, who has an id. There are two kinds:

| | A guest | A person with an account |
|---|---|---|
| Who they are | One browser | Whoever signs in, in any browser |
| What the browser has | The cookie `guest`, with a long random secret | The cookies of a session |
| Their id | A hash of the secret, which can't be turned back into it | `account:` and the id of the account |

The hash never has a colon, so nobody can make the id of an account from a guest cookie. The first game or room creates the guest. If a browser has both kinds of cookies, the account wins.

Browsers don't send these cookies for a page of another site, but they do for another port or subdomain of the same one. So the server also refuses a `POST` or a socket that comes from another address. The web app and the server must share the same one.

### Signing in

There are three ways, and each one exists only if the server has [its variables](../README.md#let-people-sign-in): Google, GitHub and a link by email. There are no passwords. Without any of them, everyone is a guest. [Better Auth](https://better-auth.com), a library, does this work, and `players/accounts.ts` is the only file that uses it.

A **session** says that a browser is signed in. It is a line in SQLite with a long random token, and the browser keeps the token in a cookie. It lasts 30 days, and starts again when the person comes back.

```mermaid
sequenceDiagram
  actor Ana
  participant Server as server
  participant SQLite
  participant Email as email server

  Note over Ana: a guest, in the middle of a game
  Ana->>Server: POST /api/auth/sign-in/magic-link (her email)
  Server->>SQLite: a hash of a new token, for 10 minutes
  Server->>Email: a link with the token
  Server-->>Ana: the cookie asked, for 10 minutes
  Email-->>Ana: the email
  Ana->>Server: opens the link, with her cookies guest and asked
  Server->>SQLite: delete the token, so it works once
  Server->>SQLite: find or create the account, and create a session
  Note over Server: her game goes to the account
  Server-->>Ana: the cookies of the session, and back to the game
  Ana->>Server: connect again, now as the account
```

**Google and GitHub** use OAuth. It means that the person signs in on their site, and that site tells our server who they are:

1. The browser asks for `POST /api/auth/sign-in/social`, and goes to the address of the reply.
2. The person accepts there. Google or GitHub sends the browser back to `/api/auth/callback/` with a code.
3. The server exchanges the code for their name and email. The code only works with the secret of our app and with a cookie of the same browser.

**One account for each email.** The three ways give the same account if the email is the same. This is safe because Google or GitHub must have verified the email. If not, the person gets the error `email_not_verified`.

**When something fails** at the end of any of the three, the browser goes back to the game with a code in the address, such as `?error=INVALID_TOKEN`.

**The cookie saves work.** A second cookie, signed by the server, says for 5 minutes who the person is. So most requests don't ask SQLite. The other side is that a session that ends in one browser can still work in another one for those 5 minutes.

**When SQLite fails**, that cookie still works. After it, the server answers `server_error`. It never takes the person for a guest, because then they would lose their game.

**A link opened in another browser** signs in that browser, and not the one that asked for it. No game comes along. The email says it.

### A guest who signs in

The request that creates the session also has the guest cookie. So the server knows which guest they were, and gives their unfinished game or their room to the account. This is the **hand-over**. It is one script in Redis: the game changes its person, the account gets the place and the guest loses it. Their friend notices nothing.

**Only the browser that asked can bring its game.** If not, somebody could send a friend a link to their own account. The friend opens it in the middle of a game, the game goes to that account, and its owner sees the character.

- With a link, the cookie `asked` proves it. It has a signature of the last email that this browser asked a link for, made with the secret of the accounts. The server compares it with the email of the account in SQLite, and deletes it once it has been used.
- Google and GitHub need nothing more, because the code only works in the browser that started.
- Without that proof, the person is signed in, but their game or room stays with the guest. After signing out, they go on with it.

**What else can happen:**

- If the account already has a game or a room, it keeps its own. The one of the guest stays as if they had closed the page.
- If the hand-over fails, such as without Redis, the person is signed in anyway, and the log says it. The game stays with the guest, so signing out gives it back. No later request tries again, because it couldn't know who asked for the link.
- After signing out, the browser is the guest of before, without what went to the account.
- The AI games of the account are new ones, whatever the guest had used.

**The name.** In a room, a person without a nickname has the name of their account. It gets the same check as a nickname. If it may be offensive or doesn't fit, they enter without a name.

### Games against the AI

The game knows who plays now: the simple rival, or the AI and whether it has stopped. The browser receives the same. The turns are the ones of any rival, and `games/ai.ts` adds the numbers and the money.

```mermaid
stateDiagram-v2
  [*] --> AI: a new game, if the budget has room
  AI --> stopped: 3 failures, or no money
  stopped --> AI: try again
  stopped --> simple: go on with the simple rival
```

The browser also learns if the AI is resting: it can't play today, so asking it again won't help until tomorrow.

**When it has stopped**, only the person can start it again, with `rivalChoice`. Moving cards or connecting again doesn't. They can also do nothing and come back within 24 hours, which start again with their choice. After the end there is nothing to choose. So if the last check of the answers fails, the game stays without it.

**A game where the AI stops is free**: it no longer counts as one of the [AI games of the person](#ai-games-of-each-person), whatever they choose then. There is one exception. If the last failure was that the AI named its character, the game still counts, because the person probably asked for it to play for free.

**The simple rival takes over** with the same character and the same cards, until the end. It finds questions of the AI in the history, and it only understands the ones that it would write itself. For the others:

- It never lowers a card because of them, and doesn't ask for a clearer answer.
- It keeps down the cards that the AI lowered.
- It doesn't ask about the same things again, if it recognizes them.
- Its turns without lowering a card count from zero, so the ones of the AI can't end the game as a draw.

**The numbers** of each game are the calls, the failures, the tokens and the cost. They are saved in the same step as what the AI did, and also when that isn't used: a failure, a person who left, or a turn that another server repeats. OpenAI charges all of those too. A log of a failure has the codes of its calls, such as `timeout`, and never a text.

**One answer can be reported**, during the game or after it. The report has the question, the answer and the name of the character, because without them nobody could say if the answer is wrong. It is encrypted, and the person only learns that it went well. If the simple rival has taken over, its answers can be reported too.

### The money of the AI

All the games together share a budget for each day, in UTC: `AI_DAILY_USD`. Every amount is an integer, in millionths of a dollar.

| Spent today | New games with the AI | Games that have already started |
|---|---|---|
| Less than the budget | Yes | They go on |
| From the budget | No: `ai_budget_spent` | They go on |
| From twice the budget | No | The AI stops after 3 tries in 4 seconds, and the person chooses |

The second limit is there because many games can start before any of them costs anything. Each person also has [a limit of games](#ai-games-of-each-person).

Many games can call the AI at the same moment, and nobody knows the cost of a call until it ends. So each try **reserves** its money first:

```mermaid
sequenceDiagram
  participant Server as server
  participant Redis
  participant OpenAI

  Server->>Redis: reserve the most that this try can cost
  Note over Redis: only if the total stays under twice the budget
  Redis-->>Server: done
  Server->>OpenAI: 1 or 2 calls
  OpenAI-->>Server: the answer, and its tokens
  Server->>Redis: change the reserve for the real cost
```

- **The most that a try can cost** comes from `ai/openAi.ts`, with the real request. It has room for the second call, which only happens if the AI names a character.
- **The real cost** is rounded up. If OpenAI didn't say it, such as when the call was cut, it is the most that the call could cost.
- **The total is never too low.** If the server dies in the middle, or Redis doesn't save the real cost, the whole reserve stays as spent.
- **The total of today has the reserves too.** So for some seconds it can be higher than the real cost, and a new game can get `ai_budget_spent` a little early.
- **If Redis doesn't answer**, the server doesn't call OpenAI, and the turn waits.

**The log warns** when little is left (`games/reserves.ts`). Each line has the level `warn`, the spent dollars, the limit and the percentage, and nothing about people or games:

| Line | When |
|---|---|
| "The AI money of today is almost gone" | The total crosses 80% of the budget. An [alert](#monitoring) also sends an email then. |
| "The AI money of today is spent: no new games with the AI until tomorrow" | The total crosses the budget |
| "The AI couldn't play: this try would go over the second limit of today" | A try is refused. Each server says it once, until a try fits again. |

The script that reserves gives the new total. So the server whose reserve crosses a line knows it, and it is the only one that writes. A real cost is lower than its reserve, so the total can go down and cross the same line again on that day. With `AI_DAILY_USD=0` there is no AI, and none of these lines.

One thing isn't counted: what Redis had, if it loses its data. The monthly limit of the project in OpenAI is the last protection.

### AI games of each person

| Who | AI games |
|---|---|
| A guest | 1, and no more until they sign in |
| All the guests of a [network](#limits) together | 5 each day |
| A person with an account | 3 each day |
| All the accounts of a network together | 20 each day |

A day is always a day in UTC. The simple rival has no limit.

```mermaid
sequenceDiagram
  actor Ana
  participant Server as server
  participant Redis

  Ana->>Server: POST /api/games, against the AI
  Server->>Redis: does this request fit in the limits?
  Server->>Redis: is there money for the AI today?
  Server->>Redis: count one more game, if there is one left
  Server->>Redis: save the new game, with the names of its counters
  Server-->>Ana: the id of the game
  Note over Server: later, the AI stops
  Server->>Redis: save the game, now without those names
  Server->>Redis: count one less in those counters
```

- **Counting** is one script in Redis. A game has the counter of its person and the ones of their network, and it counts in all of them or in none. When two requests want the last game at the same moment, only one gets it. The other one gets `no_ai_games_left`, and the person stays where they were.
- **Giving back** happens once, because only one server can save the version of the game without the names. It is also given back if the new game can't be saved. The name of a counter has its day, so a game of yesterday goes back to yesterday.
- **If giving back fails**, the game goes on, but it stays counted. The log says it.
- **Before starting**, `GET /api/me` says in `aiGamesLeft` how many are left. It is 0 if the server has no AI or no money for it. Asking doesn't count any, and the server decides again when a game starts.

`http/aiGames.ts` has the numbers. A guest who deletes their cookies is somebody new, so only the limit of the network stops them. The counter of a guest lasts 30 days, as their cookie. But each new game renews the cookie and not the counter, so a guest who keeps playing gets one more after 30 days.

### Friend rooms

Two people play in a room, and enter it with its code. Who creates it chooses the language of the chat, the timer and the call mode, and is the admin, who starts the game. The rules don't know who the admin is, so the server checks it.

```mermaid
stateDiagram-v2
  [*] --> waiting: a person creates the room
  waiting --> choosing: a friend joins, with a new game
  choosing --> waiting: one of them leaves
  choosing --> playing: both have chosen, and the admin starts
  playing --> ended: a guess, giving up, a claimed win or a report
  ended --> choosing: both want a rematch, or somebody new joins
```

**A room and its game are one saved value.** A change of the people, of the game or of a connection is always one save of the whole room. So the room and the game can't disagree, and the version decides when two people act at once. The browser gets them as two messages, `room` and `game`, with the same version.

**Time has one door**, the function `settle` in `rooms/room.ts`. It receives a room and the time, and applies everything that is due:

1. The connections of a server that died are closed.
2. If nobody is playing and the admin has been away for 2 minutes, the other person is the admin.
3. If the time of a step is over, the rules go on without that person.
4. The room closes 30 minutes after the last person goes away, or 30 minutes after a game ends without a rematch.

Every change calls `settle` before its own step. So when the time of a step is over, an action is refused even if no server had looked at the room yet. When nobody does anything, the pending work calls it, at the moment that `nextDue` says. No server keeps a timer for a room, so any of them can do it.

**Sides.** In the state, one person is `player` and the other one is `rival`. But in every browser, `player` is the person who looks at the screen. So the server turns everything around for the second person: `games/sides.ts` does it for the view, the chat and the summary, and `rooms/messages.ts` for the room.

**Leaving.** While playing, the first `leave` only gives up: the person is still in the room, and can ask for a rematch. The next one takes them out. Somebody new gets another game, and nothing of the former one.

**Enter first, leave later.** Each person is in one game or one room. Who creates or joins a room enters it, and only then leaves the place where they were. So a wrong code or a full room changes nothing, and their game goes on.

### Ready-made questions

Two friends can also play without writing. One chooses a question, and the other one answers yes, no or "I don't know". The server and `npm run play` have it, and the screens will use it next. Until then, it is next to the free text, and each question is of one kind: a text can't answer a ready-made one.

**Only codes travel.** `shared/questions.ts` has each question with its topic and its text in three languages. Its code is made from the facts of the characters, such as `hairColor:brown`, or `roles:royal+roles:ruler` for any of the two. The browser sends `askReady` with the code, and `answerReady` with `yes` or `no`. The chat and the history also have codes, so each person reads the game in their own language. The schemas refuse a code that isn't in the list.

**The rules** (`game/applyAction.ts`):

- After a yes or a no, the person who asked lowers cards. There is nothing to accept, and nothing to ask better.
- After "I don't know", or if the time to answer ends, the person who asked keeps the turn and asks another one. It is the same as with a text.
- A code never names a character, so it is never a guess. A test checks it in the texts.

**Which ones to show.** `questionsFor` of `characters/knowledge.ts` gives the ones that are true for at least one of the 24 characters. The simple rival uses the same data and the same words, in `rival/vocabulary.ts`. It also understands some things that aren't in the list, because they name a character, are rude about a body or are too close to another question.

### Offensive messages and links

Only for the texts and the nicknames of friends. A [ready-made question](#ready-made-questions) or its answer is a code, so nothing checks it. The chat with the simple rival has nobody to protect.

```mermaid
sequenceDiagram
  actor Ana
  participant Server as server
  participant OpenAI
  actor Ben

  Ana->>Server: act (ask, a rude question)
  Note over Server: has it a link?
  Server->>OpenAI: may this be offensive?
  OpenAI-->>Server: yes
  Server-->>Ana: may_be_offensive, and nothing is saved
  Note over Ana: a warning: edit it, or send it anyway
  Ana->>Server: the same, with sendAnyway
  Server->>OpenAI: may this be offensive?
  OpenAI-->>Server: yes
  Server-->>Ana: accepted
  Server->>Ben: game, where the text has the mark may_be_offensive
```

**The server decides the mark.** It asks OpenAI each time, so a browser that sends `sendAnyway` from the start gets the mark too.

**Before changing the room.** OpenAI can take up to 2 seconds. Meanwhile the next messages of that connection wait, so their order stays the same, and nobody else waits. OpenAI only receives a text that the game would accept at that moment.

**When OpenAI fails** or takes longer, the text is delivered without a mark, because a chat must not stop for this. The server doesn't ask again for 10 seconds, so a broken OpenAI doesn't delay every message. The log has the code of the failure once, until it works again, and never the text. A server without `OPENAI_API_KEY` checks nothing, and says so in the log when it starts.

**Links** (`rooms/links.ts`) are always refused, without asking OpenAI: `http://`, `www.`, an address with a path such as `t.me/abc`, and one without a path only if it has a common ending, such as `.com`. People often forget the space after a dot, so "She is old.Is he bald?" isn't a link.

**A nickname** that may be offensive or has a link is refused before the person enters the room.

### Who is connected

A room has to know who is connected: the friend sees it, and the times above depend on it. For each person it saves the name of one connection, with the id of the server and the id of the socket. A new connection replaces the name. When an old one closes, its name is no longer there and nothing changes. So a page can be loaded again, or opened in another server, in any order.

When a connection closes, its server tells the room at once, also when the server stops. But a server that dies can't tell it. So each server has a key in Redis that lasts 45 seconds, and renews it every 15. While somebody is connected, `settle` also runs every 30 seconds, and closes the connections of the servers without a key. The friend sees it a little more than a minute later at most.

When Redis comes back after a failure, each server tells the rooms again who is connected. If a game or a room was lost with Redis, its people get `closed` with the reason `lost`, and their connection stays for the next game.

### Limits

| What | At most | The error |
|---|---|---|
| Texts, ready-made questions and their answers, of a person | 10 in 10 seconds | `too_many_messages` |
| Guesses of a person in call mode, so nobody tries the 24 cards. With turns, a wrong guess already costs the turn. | 3 in 30 seconds | `too_many_messages` |
| All the messages of a connection | 200 in 10 seconds | `too_many_messages` |
| Messages of a connection that wait for their turn | 50 | `too_many_messages` |
| New games, new rooms and joins, because they fill the memory of Redis | 30 in 10 minutes for a person, 120 for a network | `too_many_requests` |
| Joins, because the code is all that protects a room | 20 in 10 minutes for a person, 60 for a network | `too_many_requests` |
| Links to sign in, because each one sends an email | 5 in 10 minutes for a person, 20 for a network, 3 for an email address | `too_many_requests` |
| Trips to Google or GitHub | 20 in 10 minutes for a person, 60 for a network | `too_many_requests` |
| New games against the AI | [1 for a guest, 3 each day for an account](#ai-games-of-each-person). For a network, 5 each day for its guests and 20 for its accounts. | `no_ai_games_left` |
| Open connections of a network in one server | 100 | The same answer as somebody without a cookie |
| Time for a request to arrive complete | 30 seconds | The connection is cut |

**The messages** are counted in the memory of each server (`sockets/rate.ts`). The limits of a person stay for 30 seconds after they leave, so connecting again doesn't reset them.

**The requests** are counted in Redis (`http/limits.ts`), for all the servers together. Somebody without a cookie is a new person each time, so only the limit of the network stops them. When one of these limits refuses a new game, a room or a join, it counts in none of them.

**The open connections** are counted in the memory of each server (`sockets/openSockets.ts`).

**A network** is an IPv4 address, or the first half of an IPv6 one (64 bits), because a home has all the addresses that start with it. But somebody can have thousands of those halves. So an IPv6 address also counts in a wider network, its first 48 bits, with 5 times the limit.

Redis never has the address, only a hash of it made with a key. It stays for 10 minutes, or for 2 days if somebody has played against the AI. That game has it too, in the name of its counters. Nobody can find the address from it without the key, which comes from `REPORTS_KEY`. The email addresses of the links are kept in the same way. What comes after a `+` doesn't count, because `ana+1@example.com` is usually the inbox of `ana@example.com`.

**When Redis is almost full.** A Redis without memory refuses every change, and then nobody could move in any game. So from 80% of its memory, new games and rooms get `server_full`, before anything is counted. The open ones go on: moves, joins, rematches and ends. Each server asks Redis every 5 seconds at most (`http/full.ts`), and the log says when it starts and when it ends. There is no check if Redis has no maximum or doesn't tell it.

**Behind a proxy**, the address of the person comes in the header `x-forwarded-for`, where anybody can also write a false one. Each proxy adds one address at the end. So `PROXIES` says how many proxies are ours, and the server only believes that many. With 0, it ignores the header.

### What Redis has

| Key | What it has | When it goes away |
|---|---|---|
| `game:<id>` | The version and a game against the rival | 1 hour after its end, or 24 hours and 10 minutes after the last action. If the person hasn't chosen a character, 1 minute and 40 minutes. |
| `room:<code>` | The version and a room with its game | When the room closes, or 24 hours after the last change if no server is there to close it |
| `place:<id>` | The last game or room where this person entered, by [their id](#who-is-asking) | With that game or room. If they left the room, up to 24 hours later. |
| `work:game`, `work:room` | The pending work, in order of time | Each item when it is done, or when its game or room is gone |
| `server:<id>` | Nothing. It only says that this server is running. | 45 seconds after the last time that the server renewed it |
| `outbox` | Finished games and reports that SQLite doesn't have yet | Each one when SQLite has it. It has no time limit. |
| `ai:spent:<day>` | What the AI has cost that day, with [the reserves](#the-money-of-the-ai) | 3 days after the last call |
| `limit:ai:day:<day>:<id>`, `limit:ai:trials:<day>:<hash>`, `limit:ai:accounts:<day>:<hash>` | The [AI games](#ai-games-of-each-person) of an account that day, and the ones of all the guests and all the accounts of a network | 2 days after the first one |
| `limit:ai:trial:<id>` | The AI game of a guest | 30 days after it |
| `limit:<what>:person:<id>`, `limit:<what>:network:<hash>`, `limit:link:email:<hash>` | How many times they have entered, joined or signed in | 10 minutes after the first one |

The announcements aren't there, because Redis doesn't keep them. There are three kinds: something changed, a room closed, and a person connected.

### What lasts

Redis deletes a game some time after its end. SQLite keeps two things of it for longer, and each line of them is an **entry**:

| Table | What it has | Kept |
|---|---|---|
| `finished_games` | One line for each game: when it ended, the kind of rival, call mode, language, who won, why and the turns. No names, chat or characters. A game that never started isn't there. The columns that start with `ai_` have the numbers of the AI: its model, the version of the prompt, the calls, the failures, the tokens, the cost in millionths of a dollar, and whether the simple rival took over. They are null if the AI didn't play. | No limit |
| `reports` | When, the reason, the language, and an encrypted text. For a friend, it has the nickname of the reported person and what they wrote in that game, at most the last 100 messages. For the AI, it has the question, the answer and the character. | 30 days |

```mermaid
sequenceDiagram
  participant Server as any server
  participant Redis
  participant SQLite

  Note over Server: the game ends
  Server->>Redis: save the end of the game, and its entry in the outbox (one step)
  Note over Server: the players already see the end
  Server->>SQLite: keep the entry
  SQLite-->>Server: kept
  Server->>Redis: remove it from the outbox
  loop every 30 seconds, each server
    Server->>Redis: is anything still in the outbox?
    Server->>SQLite: keep it
    Server->>Redis: remove it
  end
```

**The outbox** is a list in Redis with the entries that SQLite doesn't have yet. Redis saves the end of a game and its entry together, so neither exists without the other. Two servers can send the same entry, but its id can be in the table only once, so the second time nothing happens.

The line of a game is written when it ends. So the calls of the AI that end later aren't in it: the last check of the answers, and a turn that was cut because the person left. The budget of the day does count them.

**The totals.** The table `totals` has the wins, losses and draws of each account, against each kind of rival. A report doesn't count. The entry of a game says which accounts played and how it ended for each one. The server adds that to the totals in the same step that writes the line of the game, and only if the line isn't there yet. So an entry that arrives twice counts once. The line itself has nobody's name. If the account was deleted meanwhile, its total is ignored. The games that somebody finished as a guest don't count.

**When SQLite fails**, the games go on, and a server can also start without it. The entries wait in the outbox, and any server sends them later. The log says it once, until it works again. `/health` doesn't look at SQLite, because a new server wouldn't fix it. But Redis keeps the outbox in memory, so what is waiting is lost if Redis is lost.

**Encryption.** `REPORTS_KEY` encrypts a report before it leaves the game or the room, with AES-256-GCM. This also notices any change: a text can't be read if somebody changed it or moved it to another report. The key is never in the database, so a stolen database shows no text. We can read the reports with `npm run reports`, which is in `apps/server/reports`. If the key changes, the former reports can't be read any more, and everybody has to sign in again. Every hour, a server deletes the ones that are older than 30 days.

**Tables.** `data/tables.ts` and `data/accountTables.ts` describe them with Drizzle, a library that writes the SQL and knows the type of each column. After a change there, `npm run tables` compares it with the last version and writes a file with the difference in `apps/server/migrations`. Each of these files is a **migration**, and Git keeps them. Before its first query, a server applies the ones that the database doesn't have. If two servers do it at once, only one succeeds, and the other one sees it done when it tries again.

**A file or a hosted database** is only another `DATABASE_URL`. Several servers can share a file only if they run on the same computer.

### What an account keeps

| Table | What it has | Kept |
|---|---|---|
| `accounts` | The email, the name that Google or GitHub gave, and the language of the browser that created it | Until the person deletes the account |
| `providers` | Which user of Google or GitHub it is | With the account |
| `sessions` | The token of each browser, and when it ends | Until it ends or the person signs out, 30 days at most |
| `verifications` | The links that nobody has opened yet, with their email, and the trips to Google or GitHub | 10 minutes, and until the next cleaning |
| `totals` | Wins, losses and draws | With the account |

Better Auth decides the columns of the first four tables. We leave some of them empty on purpose: the picture, the address and the browser of each session, and the tokens of Google and GitHub.

`POST /api/auth/delete-user` deletes all of it at once. The lines of the finished games stay, because they have nobody's name. The totals go first, so if something fails, the person can try again. Every hour, a server also deletes the sessions and the links whose time is over, and any totals without an account.

Better Auth sends nothing about us to anybody, and writes no logs. The server only calls Google or GitHub when somebody comes back from there.

### Messages

The exact data of each message is in [`packages/core/src/protocol`](../packages/core/src/protocol/index.ts): `http.ts` for the requests, `sockets.ts` for the socket messages and `errors.ts` for the errors.

| HTTP request | What it does |
|---|---|
| `GET /health` | Tells the hosting that the server and Redis work |
| `GET /api/me` | Who you are, how many AI games you have left, the game or room you can return to, the ways to sign in, and the totals of your account |
| `POST /api/games` | Starts a game against the AI or the simple rival. With the id of the previous game, the first turn alternates. |
| `POST /api/rooms` | Creates a room: chat language, timer, call mode, nickname |
| `POST /api/rooms/:code/join` | Joins a room with a nickname |
| `POST /api/auth/sign-in/magic-link` | Sends a link by email |
| `POST /api/auth/sign-in/social` | Gives the address of Google or GitHub, where the browser has to go |
| `POST /api/auth/sign-out` | Ends the session of this browser |
| `POST /api/auth/delete-user` | Deletes the account |

Two more are only for links: `GET /api/auth/magic-link/verify` from the email, and `GET /api/auth/callback/<provider>` from Google or GitHub. They send the browser back to the `callbackURL` of the first request, which must be a path of the game.

| Socket message | Direction | What it does |
|---|---|---|
| `watch` | to the server | Enters your game or room, and receives everything again after a reconnection |
| `act` | to the server | One player action, such as a question or a lowered card. With `sendAnyway`, a text that may be offensive is delivered. |
| `start` | to the server | The admin starts the game |
| `leave` | to the server | Gives up. When nobody is playing, leaves the room. |
| `report` | to the server | Ends a game with a friend without a winner, and both know who did it. After its end it also works, but nobody is told. Against the AI, reports one answer, and the game goes on. |
| `rivalChoice` | to the server | When the AI has stopped: asks it again, or goes on with the simple rival |
| `rematch` | to the server | Asks your friend for another game. When both ask, the room goes back to choosing. |
| `game` | to the browser | Your complete view, the chat, the deadline and the state of the rival |
| `room` | to the browser | Who is here, who has chosen, who the admin is |
| `closed` | to the browser | The room closed, the game was lost, or you opened it in another place |

The server replies to each socket message: it went well, or the code of an error. `game` and `room` include the time of the server, and the browser must use it for countdowns, because its own clock can be wrong.

The connection stays open between games: after `POST /api/games`, the browser sends `watch` with the new game. A rematch with a friend is a socket message, because the friend has to see it and agree.

**A client for the terminal.** `npm run play` is in `apps/server/play`, to try the server without a browser. It does the same as a browser: the requests and messages of `protocol`, and a cookie. So it can't import anything from `apps/server/src`, and lint enforces it. Vite builds it as it builds the evals. `commands.ts` turns what a person types into messages, and `news.ts` compares the last two messages of the server and writes only what changed. Both are plain functions with their tests. `main.ts` has the terminal, HTTP and the socket.

### Monitoring

It answers two questions: does the server work well now, and what happened when it didn't? Four words help to read this part:

- **Grafana** is a website that keeps what a server tells about itself, shows it in charts and sends an email when something is wrong. We use its free plan, [Grafana Cloud](https://grafana.com/products/cloud/).
- **OpenTelemetry** is a common format to send it. Many other tools understand it too, so nothing in the code depends on Grafana.
- **A number** is a count or a time, such as how many games started. Grafana has one value of each number per minute.
- **A trace** is the story of one request or message: all that the server did to answer it, and how long each step took.

**What is measured.** `numbers.ts` has the complete list, and nothing else can create a number.

| Area | Numbers | What each one is divided by |
|---|---|---|
| Requests and socket messages | How many, and how long | `http` or `socket`; the route or the name of the message; for how many, also the result: `ok` or the code of the error |
| Connections | Open now | |
| Games | Started, finished | The rival. For the finished ones, also the reason and call mode. |
| Rooms | Created, joined | |
| Saves | The ones that started again because another change came first | Game or room |
| Calls to Redis, SQLite, OpenAI and the rival | How many, and how long | The service and the operation, such as `gameStore.save`; for how many, also `ok` or `failed` |
| Texts between friends | How many, by what OpenAI says | `fine`, `flagged` or `not_checked` |
| Outbox | Entries that wait for SQLite | |
| Redis | The used part of its memory, from 0 to 1 | |
| Process | Memory, and the longest pause of each minute | |
| The AI | Calls, tokens, dollars, and how much of today's money is spent. | The job, the model, and the result or the kind of token |

These divisions are called **labels**. Each combination of labels is one more line for Grafana, and the free plan has 10,000. A server makes about 600. So a label only has values from a short list of ours, and never an id or a text.

**Measuring from outside.** `main.ts` creates every piece and wraps some of them, as in `monitor.watch("redis", createRedis(...))`. The result works the same, but each call is measured with its own name. So `games`, `rooms`, `data` and `ai` don't know that somebody measures them. Only the two places where people come in need a small hand: `http/requests.ts`, and the option `measure` of the sockets.

**A trace.** This is what Grafana shows when a person asks a question to a friend:

```text
socket act                          212 ms
├─ redis roomStore.load               1 ms
├─ openai moderation                205 ms
├─ redis roomStore.load               1 ms
└─ redis roomStore.save               2 ms
```

Here the slow part is OpenAI. A request, a message and each call to the rival are a trace of their own. What a message leaves running after its answer isn't in its trace. Work that nobody asked for, such as the look at the pending work each second, has numbers and no trace, or it would hide the others. `/health` isn't measured, for the same reason.

**What is never sent.** No messages, nicknames, room codes, ids of people, cookies, addresses, emails or characters. Three rules make it so:

- The numbers and the traces only have the labels above. A step that fails also has the type and the code of its error, never its text.
- The logs are the same lines as in the standard output, which already hide the private parts. They lose the name of the computer.
- OpenTelemetry has libraries that measure Redis or the web requests by themselves. We don't use them, because they would send the codes of the rooms and the keys of Redis.

`test/monitoring.test.ts` checks it: it takes the place of Grafana, complete games are played, and then it searches for each text, name, code, cookie and address in everything that arrived.

**When Grafana doesn't answer**, the games don't notice it. Nobody waits for it, and each sending stops after 10 seconds. Up to 2,048 steps of traces and 2,048 lines of logs wait in memory, and what doesn't fit is lost. The numbers lose nothing, because each time the server sends the totals since its start. The standard output says once that the monitoring doesn't arrive, until it works again.

**Without `OTEL_EXPORTER_OTLP_ENDPOINT`**, nothing is wrapped or sent. With it, only the queries of Better Auth aren't measured, because it looks inside of the object that would be wrapped. Its requests are.

**Charts and alerts** are files in the folder `monitoring`: `dashboard.json` and `alerts.json`. `npm run grafana` sends them to Grafana Cloud. The alerts arrive by email:

| Alert | When |
|---|---|
| The server is down | No server has sent anything for 5 minutes |
| Many answers fail | More than 5% end with `server_error`, for 10 minutes |
| Redis or SQLite fails | Its calls fail, for 5 minutes |
| Finished games don't get to SQLite | Something waits in the outbox for more than 15 minutes |
| OpenAI fails | More than half of its calls in 15 minutes, and at least 3 |
| The AI money of today is almost gone | More than 80% is spent |

To change a number, change `numbers.ts` and the files that use it. A test fails if a chart or an alert uses a number that doesn't exist. In Grafana, `whox.games.started` is `whox_games_started_total`: dots are `_`, what only grows ends in `_total`, and a unit goes at the end, such as `_seconds`.

### Running it

**Build.** Vite puts the server and the parts of the core that it uses in `dist`, because Node can't run the source files of the core. `dist/main.js` has the code, and the list of characters is in a file next to it. The npm packages and the migrations stay outside.

**`GET /health`** answers 200 when Redis works. If not, it answers 503 with the name of the part that fails. It waits 1 second at most, also when Redis hangs. The server uses two connections with Redis, because one that listens to announcements can't do anything else, and `/health` checks both. The server can start before Redis, and connects again by itself. It also checks the connections every 5 seconds, because Redis can disappear without closing them.

**Stopping.** After SIGTERM or Ctrl+C, the server does this in order:

1. It takes no more pending work, stops its rivals and gives their turns back to the list, so another server takes them in a second. At the same time it cuts the sockets, and tells the rooms who went away. The browsers connect again by themselves. This takes 1 second at most.
2. It takes no new requests and cuts the connections that haven't sent a complete one. The others have 5 seconds to get their answer.
3. It waits for the entries that are on their way to SQLite, and closes Redis. Both together take 1 second at most.
4. It closes SQLite.
5. It sends what is left to Grafana, in 1 second at most, and exits with 0.

It exits with 1 only if something fails or takes more than 10 seconds.

**Logs** are JSON lines in the standard output, one for each request: method, route, status and time. The route is the pattern, such as `/api/rooms/:code`, because the code of a room is private. It is `/api/auth/*` for all the accounts, because the address of a link has its token. If somebody can't sign in, a line has the reason as a code. An error only shows its type, its code and where it happened. Its text could repeat what a person wrote. `/health` has a line only when it fails. When Redis doesn't answer, there is one line for each new reason. With [monitoring](#monitoring), Grafana receives them too.

**Images.** The one of the server has Node, `dist`, the migrations and the packages it needs. It has no shell and no npm, and runs without administrator rights. `apps/web/Dockerfile` serves the built web app with nginx. `compose.yaml` starts both with Redis. The three containers can't write on their disk or get more permissions. SQLite is in a volume, which is a folder that Docker keeps when the container is gone. It belongs to the user of the image, because a new volume copies the owner of the folder `/data` of the image.

## AI rival

`apps/server/src/ai` has `createOpenAiRival`, a `Rival` that thinks with OpenAI. The server uses it in the [games against the AI](#games-against-the-ai). Only this folder can import `openai`, and lint enforces it. It also has the check of [offensive messages](#offensive-messages-and-links), in `moderator.ts`.

| File | Its job |
|---|---|
| `openAiRival.ts` | The three methods of `Rival` |
| `prompts.ts` | All the text that tells the model what to do, with its version |
| `history.ts` | What each job receives of the game |
| `replies.ts` | The schemas that the model must follow |
| `openAi.ts` | Sends the requests of the rival, and turns their results into numbers and codes |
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
- **Names in another form.** The person can ask the model to hide the name in its answer. So `findName`, in the core, also finds a name with its letters one by one, backwards, with an "s" at the end, without spaces, or with numbers, emojis or letters that look the same. It also knows other names, such as "Blue Spirit". It only reads what the AI writes: for a person, the rules look for the exact name. Names of three letters or fewer are close to everyday words, such as "Mai" and "mais", so fewer forms of them are found. No code can find a translation, a rhyme or other hints.
- **Level.** With `names`, the model only receives the names of the characters and of the series. With `facts`, also our 12 facts for each one, without the unknown ones.

**Failures and numbers.** The rival doesn't try again after a failure, because whoever uses it decides that: the server [tries 3 times](#games-against-the-ai). After each request it reports the job, the model, the version of the prompt, the time, the tokens, the cost and a code, such as `ok` or `timeout`. It never reports a text, because the errors of OpenAI can repeat what we sent. `store` is off, but OpenAI can still keep the texts for up to 30 days to detect abuse.

**Cost.** Each request also reports the most it can cost, `mostUsd`: a token for each byte that we send, because a token is never shorter, and the whole limit of output tokens. Sometimes OpenAI doesn't say what it charged, such as when the connection is lost. Then the cost is `null`, and whoever counts the money must take `mostUsd`. Before the first request of a reply, the option `reserve` receives the most that each one can cost, so [the games](#the-money-of-the-ai) can keep that money. Only an error that OpenAI answers, or a request that never reached it, costs nothing. If one detail of the tokens is missing, it counts at the highest price.

**Evals.** `npm run evals` is in `apps/server/evals`. Vite builds it as it builds the server, in a file of its own. It measures two things:

- **Questions.** Each one is the first of a game, and has the answer we expect. The model also returns if it means yes, no or something else, and the evals compare that value.
- **Games.** The scripted rival plays your side and answers from our facts. The evals count who wins, the cards lowered by mistake and the failures. The characters are the same in every run.

Before each request, the evals check that the limit has room for the most it can cost, together with the ones that are still running. So they can stop a little early, but they don't go over it. `npm test` runs all of this with a fake OpenAI.

## Patterns

**One source for the numbers** (`game/limits.ts`).
The rules, the rival, the server and the texts all take the limits of the game from there.

**State machine with a reducer** (`game/applyAction.ts`).
The game is always in one phase: choosing, asking, answering, reviewing, lowering or ended. Call mode has no turns, so a single phase, calling, replaces the four in the middle. An AI game starts by itself once both sides have chosen. A game between people waits for the action `start`. `applyAction` receives the state and an action, and returns either a new state or a rejection. It is like a `useReducer`, but outside React, so it can be tested without a screen.

**View projection** (`game/view.ts`).
The full state includes both hidden characters. Nobody receives it. `viewFor(state, side)` builds what one side may see, field by field. Tests search the views for leaks. In a game between people, the second person is `rival` in the state but `player` on their own screen, so `game/sides.ts` turns their view and their summary around. The server keeps the state for itself.

**Ports and adapters** (`characters/adapter.ts`, `rival/rival.ts`).
The game depends on an interface, not on a specific API or AI. A series of characters is a `CharacterSetAdapter`, and an opponent is a `Rival`. The server has one series and two rivals.

**External store** (`session/gameSession.ts`).
The session keeps the state outside React and exposes `subscribe` and `getSnapshot`. React reads it with `useSyncExternalStore`, so no state library is needed.

**Validation at the borders** (zod).
Data from outside is checked before use: the API, the rival's replies, the saved games and every message, on both sides. Player actions are checked inside the rules (`applyPlayerAction`).

**One description of every message** (`protocol`).
There are two ways to talk. With HTTP, the browser asks for something and gets one reply. With a socket, the server can also send a message when nobody asked, such as when the rival moves a card.
Each message has a zod schema, and its TypeScript type comes from it, so both sides use the same one. A message with an unknown field is refused. So is a game that shows the rival's character before the end. Each side checks everything it receives, and the tests of the server check everything it sends.

**Safe failures** (`session/types.ts`).
Every failure becomes a short code, such as `server_error`. The ones that are a mistake of ours, such as `message_not_read`, also go to one reporter in `App.tsx`, and never include names or messages. The person gets a text and a way to go on. If the rival stops, that is a button to try again, and with the AI also one to go on with the simple rival. If the app crashes, it is a page with a button to reload.

**One tab at a time** (`app/useOnlyTab.ts`).
All tabs are the same person, and the server only talks with the last connection of each person. So only one tab plays. The browser gives a lock to one tab (Web Locks), and the others show a message with a "Play here" button before they take the game. When a tab loses the lock, its session closes the connection and the game waits in the server. When the playing tab closes, a waiting one goes on. Without https, browsers don't offer locks, and then every tab can play.

**Dependency injection.**
Time, randomness, storage, the rival, `fetch` and the socket are passed in. Tests can replay the same game with a fixed seed. Only `App.tsx`, and `main.ts` in the server, pick the real pieces.

**Declarative shell, imperative core** (`scene`).
`BoardScene` is a normal React component with props. Inside, a class (`engine/stage.ts`) moves the cards directly, because updating React on every frame would be too slow.

**Nobody changes in front of the person** (`scene/useDealtCards.ts`).
The home screen has other cards than the game. So when other people come to the board, all the cards fall first, they change while they lie down, and then the new ones rise. With reduced motion they only change.

**Loading and fallback.**
The 3D code loads after the first screen. Without WebGL, the same props go to a flat board.

## Tests

`npm test` runs the tests of the three packages. `npm run test:server` and `npm run test:e2e` run the ones that need Docker or a browser. Both get a Redis and a SQLite of their own from `scripts/stores.js`, in free ports, which are removed at the end.

| Where | What it checks |
|---|---|
| `packages/core/src` | The rules, the characters, the rival and the messages. Also 200 complete games of the simple rival, to know that a person can beat it but not always. They run in Node, without a browser. |
| `apps/web/src/session` | The requests, the connection and the snapshot, without a network: the test is the server. They run in Node. |
| `apps/web/src` | The texts and the calculations of the board, in a simulated browser. |
| `apps/web/src/app/*.test.tsx` | The screens and dialogs, with the flat board. The test gives the messages of the server, and checks what each button sends. |
| `apps/server/src` | How the server runs a game and a room, with a store in memory and a clock that the test moves. Also the routes, the sockets, the cookies, the accounts with fake emails and a fake GitHub, the logs, the records, the monitoring and stopping. Without Redis, but with a real SQLite in a temporary folder. |
| `apps/server/reports` | What `npm run reports` shows. |
| `apps/server/test/store.test.ts` | What is saved in a real Redis, two servers that change the same game or room, and the limits and the budget of the AI that they share. |
| `apps/server/test/games.test.ts` | Complete games against built servers as real processes, with real sockets. Servers stop or die in the rival's turn, connections drop, and Redis goes away. The games that end are in SQLite, also when one server can't open it. |
| `apps/server/test/ai.test.ts` | Games against the AI, with a small fake OpenAI on the same computer: it fails three times and the simple rival goes on until the end, that game doesn't count, there is no budget, a guest has no more games, and an answer is reported. |
| `apps/server/test/rooms.test.ts` | Two friends in two of those servers: a complete game, call mode, refusals, lost connections, rematches, an encrypted report and what time does. The test doesn't wait for minutes. It moves the times of the saved room back, and the servers do the rest. |
| `apps/server/test/accounts.test.ts` | With a small email server on the same computer: a guest starts a game, signs in with the link that arrives, and goes on in another browser and another server. A guest who opens the link of somebody else keeps the game. |
| `apps/server/test/monitoring.test.ts` | Everything that a server sends to Grafana during complete games, and that nothing in it is private. Also a server that can't send it. |
| `apps/server/test/server.test.ts` | How the process starts and ends, and a Redis that stops, hangs and returns. |
| `apps/web/e2e` | Four tests in a real browser, with the built web app and server, a real Redis and the 3D board. Three are against the simple rival: a turn with the mouse, a phone with reload and a second tab, and a whole game with the keyboard. In the other one, two people play a whole game in a room and choose again. They also check accessibility. |

The games, the rooms and the accounts in `apps/server/test` have a last check that is the same for all their tests. Everything that a person received must follow the schemas and, before the end, not have the character of the other side. The logs of every server, also of one that died, must not have a text, a name, a room code, a cookie, an email, the token of a link or the address of a person.
