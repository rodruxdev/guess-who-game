# Connect the web app with the server

The server already runs every game: against the AI, against the simple rival and between friends. The web app plays with it against the simple rival, and [architecture.md](architecture.md#the-web-app-and-the-server) explains how. This document has everything that is missing: the steps, the screens and the errors.

It is for the owner, and for the agent that builds the screens. When something is built, move what is still useful to [architecture.md](architecture.md) and delete it here. This file disappears at the end.

The simple rival is the one that follows a script. Paths that start with `app/`, `session/` or `i18n/`, and `App.tsx`, are in `apps/web/src`.

## 1. What is already there

Use these for the next steps:

| What you need | Where it is |
|---|---|
| Create or join a room | `newRoom` and `joinRoom` of `session/requests.ts`. The session doesn't use them yet. |
| Watch a room | `watch({ roomCode })` of `session/connection.ts`. The snapshot already has `room`, and it forgets the `game` when the room changes to another one. |
| Send any message | `send` of the same file. The session only gives `act` to the screens. |
| Send an action and show why it was refused | `app/useActions.ts` |
| The text of a refusal | `app/refusals.ts`. Each code of [section 5](#5-the-error-codes-that-are-missing) is already there, with a general text. |
| A button that waits while nothing can be sent | `app/ui/SendButton.tsx` |
| A page for a game that can't go on | `app/ClosedPage.tsx` |

What the browser must never do:

- **Choose or know the character of the rival.** It arrives in `view.other.secret` when the game has ended, and it is null before.
- **Apply the rules.** It doesn't call `applyAction` or `applyPlayerAction`. It sends the action, and draws the next `game` message. To know which buttons to show, it reads fields that the server has already worked out, such as `view.toAct`, `view.canGuess`, `view.requestsLeft` and `view.own.canSurrender`.
- **Use its own clock for a deadline.** The clock of a computer can be wrong. [Section 2](#the-clock) explains how to count.
- **End a step because its time is over.** The countdown stops at zero, and the server says what happens next.

## 2. What the messages say

The exact fields are in [`packages/core/src/protocol`](../packages/core/src/protocol/index.ts), and `apps/server/play` is a complete client of all of them for the terminal, in few lines.

- **In a room, `room` and `game` have the same version**, and `room` arrives first.
- **`room_closed`** is the reason of `closed` when the game ended 30 minutes ago without a rematch. The connection stays open for the next game. A room also closes 30 minutes after the last person goes away, but then nobody is there to receive this.

### The clock

Every time from the server (`view.deadline`, `view.claimWinAt`, `room.adminChangeAt`, `room.closesAt`) uses the clock of the server, in milliseconds. `serverNow()` of `session/connection.ts` says what time it is there now. The session doesn't give it to the screens yet.

It counts from the last message with `performance.now()`, which only knows how long the page has been open. So it doesn't matter if the clock of the computer is wrong.

## 3. The steps

Each step can be a pull request of its own, and the app works after each one. The first three are built. The game needs the server now, so don't run `npm run deploy`: GitHub Pages only has files, and there the game couldn't start.

Every step also has the checks of [`CLAUDE.md`](../CLAUDE.md), and updates `docs/architecture.md` and the README if they say something else.

| Step | What works after it |
|---|---|
| [4. The AI](#step-4-the-ai) | Games against the real AI |
| [5. Friend rooms](#step-5-friend-rooms) | A complete game between friends, with turns and without a timer |
| [6. Timer and call mode](#step-6-timer-and-call-mode) | The two settings of a room that are left |
| [7. Offensive messages and reports](#step-7-offensive-messages-and-reports) | The warning, the alert, and leaving with a report |
| [8. Accounts](#step-8-accounts) | Signing in, and the totals |

**The hosting** isn't chosen yet. Either it can send `/api` and `/socket.io` of one domain to the server, or only the nginx container is public and the server is private behind it. nginx already passes both, and it looks for the address of `server` only when it starts. So after creating that container again, restart `web` too. `PROXIES` is how many proxies are in front of the server, and the hosting may add one more.

### Step 4: the AI

| File | Change |
|---|---|
| `session/gameSession.ts` | `newGame` receives the rival, and a new function sends `rivalChoice` and `report` |
| `app/HomeScreen.tsx` | [Two rivals to choose](#home) and the games left |
| `app/GameHeader.tsx` | Which rival is playing, from `game.rival.type` |
| `app/chat/MessageList.tsx` | [Report an answer](#report-an-answer-of-the-ai) |
| New | [The AI has stopped](#the-rival-has-stopped), and [no AI today](#no-ai-today) |

**Easy to get wrong:** `view.mode` is `ai` for the AI and for the simple rival. Look at `game.rival.type`. Also, it can change from `ai` to `simple` in the middle of a game.

**It is finished when** the owner has played a game with a key of OpenAI, and these work with the fake connection: the AI stops, the simple rival goes on, and each reason not to have the AI.

### Step 5: friend rooms

| File | Change |
|---|---|
| `session/gameSession.ts` | Keeps the last `room` too. New: create, join, start, rematch and leave a room. |
| `app/CreateRoom.tsx`, `JoinRoom.tsx`, `WaitingRoom.tsx` (new) | [Create](#create-a-room), [join](#join-a-room) and [wait](#the-waiting-room). For now, send `timerMinutes: null` and `callMode: false`. |
| `app/GameApp.tsx` | Looks at `room.state` before `view.phase`, and reads the code of a link |
| `app/HomeScreen.tsx` | "Play with a friend" and "Join" work. The texts `soon.friend` and `soon.code` disappear. |
| `app/ChooseScreen.tsx` | [Choose and start](#choose-and-start) |
| `app/GameHeader.tsx`, `app/GameDialogs.tsx` | The name of the friend, [the friend is away](#the-friend-is-away) and [give up](#give-up-or-leave-and-report) |
| `app/EndingScreen.tsx` | [The end with a friend](#the-end-with-a-friend) |

**Easy to get wrong:**

- When `room.gameId` changes or is null, `connection.ts` forgets the `game` of before. If the friend leaves while choosing, only a `room` arrives, and nobody says that the game is gone. But `last` in `app/GameApp.tsx` keeps the former game on the screen until the next one arrives, for "Play again". In a room, look at `room.state` first.
- To give up, send `act` with `{ type: "surrender" }`, not `leave`. While playing, `leave` only gives up. But if the game has just ended, the same `leave` takes the person out of the room.
- After their own `leave`, a person gets no `closed`. The reply is enough to go home.
- "Home" on the final screen must send `leave`. If it only disconnects, the friend sees "away" and waits.
- A link to a room is `/guess-who-game/#room=7KD2MX`. What goes after `#` never reaches a server or its logs. Never join only because the link was opened: joining ends the game that the person had.
- The friend can use another language on their screens. The buttons "Yes" and "No" send a text, so take it from the language of the chat: `i18n.getFixedT(game.language)`.
- Until step 7, `may_be_offensive` needs a simple text: "This message may be offensive. Write it in another way."

**It is finished when** two browsers play a whole game and a rematch. Add one browser test with two contexts of the same browser.

### Step 6: timer and call mode

A choice in [create a room](#create-a-room), a countdown in `app/GameHeader.tsx`, and [call mode](#call-mode), which changes `app/step.ts`, `app/GameScreen.tsx` and `app/board/GameBoard.tsx`.

**Easy to get wrong:** `view.toAct` is null in call mode, and `view.turn` means nothing. When a countdown gets to zero, the message of the server can take one or two seconds more.

**It is finished when** a missed turn, a claimed win and a call game with a wrong guess work in two browsers.

### Step 7: offensive messages and reports

[The warning and the alert](#the-warning-and-the-alert), and [the report of a friend](#give-up-or-leave-and-report), in `app/chat/MessageList.tsx`, `app/GameScreen.tsx` and `app/GameDialogs.tsx`. Also [what happens with what you write](#what-happens-with-what-you-write).

**Easy to get wrong:** the warning must keep the text and the action. "Send anyway" repeats the same `act` with `sendAnyway: true`. Don't send it from the start: it changes nothing, because the server decides the mark.

**It is finished when** both sides see it with a real key of OpenAI. Without a key, the server checks nothing.

### Step 8: accounts

Everything about accounts is here, except their lines in [section 5](#5-the-error-codes-that-are-missing).

- **Files:** `session/requests.ts`, `app/HomeScreen.tsx`, a new `app/AccountDialog.tsx`, and `i18n`, where `soon` disappears.
- **Use plain requests**, as for the games, and only in `session`. The server uses Better Auth, but it refuses most of its requests, so the client that Better Auth has for the browser doesn't work here. These are all:

| Request | Body | Then |
|---|---|---|
| `POST /api/auth/sign-in/social` | `signInSchema`: `provider` and `callbackURL` | Go to the `url` of the reply (`signInReplySchema`) |
| `POST /api/auth/sign-in/magic-link` | `signInByEmailSchema`: `email`, `callbackURL` and `metadata.language` | Show "The link was sent" |
| `POST /api/auth/sign-out` | None | Connect the socket again |
| `POST /api/auth/delete-user` | None | The same |

- **`callbackURL`** is the path of the game where the browser comes back, such as `/`. If something failed, the address also has `?error=` with a code, such as `INVALID_TOKEN` for an old link or `email_not_verified`. Take it out of the address after you read it.
- **`GET /api/me`** says who they are. `signIn` has the ways that this server has, so show only those. `totals` is null for a guest, and also if the server can't read them now. `name` can be null in an account, because the link by email gives none.
- **`aiGamesLeft`** is 1 for a guest, once, and 3 each day for an account. It is 0 for everybody if the server has no AI or has spent the money of the day. A new guest can also have 0, because all the guests of a network share 5 each day.
- **After signing in or out, connect the socket again** and ask for `GET /api/me`. A connection keeps the person that it had at the start.
- **What a guest was doing comes with them**, unless the account already had an unfinished game or a room. Then the account keeps its own. With a link by email, it only comes in the browser that asked for the link. If it doesn't come, it is there again after signing out. So look at `returnTo` again.
- **The link by email** works once, for 10 minutes. It can be opened in another browser, and then that one is signed in, not this one, and no game comes with it. It has its own limit, with `too_many_requests`.
- **If the server can't check who the person is**, it answers `server_error`. Don't show them as a guest.

| Screen | Shows | Buttons |
|---|---|---|
| Sign in, from the home screen | A dialog with the ways of `signIn`. Without any, there is no button for it. | "Go on with Google", "Go on with GitHub", and a field for the email with "Send me a link" |
| The link was sent | "Look at your email. The link works for 10 minutes, and only once." If it is too late: "This link doesn't work any more. Ask for another one." | "Close" |
| Signed in | The name, or "Your account" without one, the games against the AI that are left today, and the wins, losses and draws against each kind of rival. A game that ended with a report doesn't count. | "Sign out" |
| Delete the account | A dialog: "This deletes your name, your email and your totals. You can't undo it." | "Keep it", "Delete my account" |

In a room without a nickname, the friend sees the name of the account.

**It is finished when** a guest starts a game, signs in in each of the three ways and goes on with it, also in another browser. The first browser then says that the game is open in another place. The totals grow when the game ends.

## 4. The screens that are missing

How to read them:

- `room.` and `game.` are the fields of the last message of that name, and `view.` is `game.view`. In them, `player` is always the person who looks at the screen.
- **The friend** is `room.rival.name`, or the text "Guest" if it is null. Here the friend is called Ana.
- **Every button that sends something** stays blocked until the reply, so nobody sends it twice.
- **Errors** only names the special ones. Any request can also fail with `too_many_requests`, `server_error` or `unreachable`, a new game or room with `server_full`, and any socket message with `too_many_messages`, `server_error` or no reply. Those already have their texts in `app/refusals.ts`.
- Texts in quotes are proposals in English. `design/system.md` has the rules of the design: when a button can lose something, the safe one is orange and goes first.

### Home

It already has the simple rival, "Continue game", the dialog before a new game, and what to do when `GET /api/me` fails. What is missing:

- **Shows:** how many games against the AI are left (`aiGamesLeft`), and "Go back to the room" if `returnTo` has a `roomCode`.
- **Buttons:** "Play against the AI" sends `POST /api/games` with `opponent: "ai"`. "Play with a friend" opens [Create a room](#create-a-room). "Join" opens [Join a room](#join-a-room).
- **In the dialog**, if `returnTo` is a room: "You are in a room. If you go on, you leave it. If you are playing, you lose." It also comes before joining a room.
- **Errors:** the ones of [No AI today](#no-ai-today).

### No AI today

- **When:** `POST /api/games` with `opponent: "ai"` gets `no_ai_games_left`, `ai_budget_spent` or `not_available`. Also after "Play again".
- **Shows:** a dialog with the text of the error in [section 5](#5-the-error-codes-that-are-missing). For a guest with `no_ai_games_left`, also "Sign in to play more".
- **Buttons:** "Play against the simple rival" sends the same request with `opponent: "simple"`. "Cancel".

### Create a room

- **When:** "Play with a friend".
- **Shows:** a form with the language of the chat (at first, the one of the screens), the minutes for each step (none, or `TIMER_MINUTES`), call mode, and an optional nickname. With call mode, the timer is none. The last nickname can stay in `localStorage`.
- **Buttons:** "Create the room" sends `POST /api/rooms`, and then `watch` with the `roomCode`.
- **Errors:** `offensive_nickname`, next to the nickname. Check the form first with `newRoomSchema`: a nickname has 20 characters at most, and no invisible ones, such as the ones inside some emojis. The server only says `invalid_request`, without the reason.

### Join a room

- **When:** "Join" on the home screen, or a link with `#room=`.
- **Shows:** the code, already written if it came in the link, and an optional nickname. The settings of the room are only known after joining.
- **Buttons:** "Join" sends `POST /api/rooms/:code/join`, and then `watch`. Check the code first with `roomCodeSchema`, which accepts small letters. For the nickname, `joinRoomSchema`.
- **Errors:** `room_not_found`, `room_full`, `offensive_nickname`. After any of them the person is still in their former game.

### The waiting room

- **When:** `room.state` is `waiting`. There is no `game` yet, so the board is the one of the home screen.
- **Shows:** the code in big letters (`room.code`), "Send this code to a friend", and the settings (`room.settings`). If Ana has just left: "Ana left the room".
- **Buttons:** "Copy the link" sends nothing. "Leave the room" sends `leave`.

### Choose and start

- **When:** `room.state` is `choosing`. It is today's `ChooseScreen` with who is here.
- **Shows**, from `room.player`, `room.rival` and `room.admin`:

| Situation | Text | Button |
|---|---|---|
| `player.hasChosen` is false | "Choose your character. You can't change it later." | "Play with this character" sends `act` with `choose` |
| Only you have chosen | "Ana is choosing" | |
| Both have chosen, and `admin` is `player` | "Both are ready" | "Start the game" sends `start` |
| Both have chosen, and `admin` is `rival` | "Ana has to start the game" | |
| `rival.connected` is false | "Ana is away. The game starts when Ana is back." | "Start the game" is disabled |
| `adminChangeAt` isn't null, and `admin` is `rival` | "If Ana doesn't come back, you will be able to start in 1:32" | |

- "Leave the room" sends `leave`. Ana goes back to the waiting room, and the next game has other cards.
- **Errors of `start`:** `not_admin` and `not_available`, when something has just changed. The next `room` already shows it.

### The friend is away

- **When:** while playing, `view.other.connected` is false, or `view.claimWinAt` isn't null.
- **Shows:** "Ana is away. You can wait, or claim the win in 1:32". The time is `view.claimWinAt`. If it is 0, Ana missed two turns in a row: "Ana isn't playing. You can claim the win."
- **Buttons:** "Claim the win" sends `act` with `claimWin`. It appears when that time is over by [the clock of the server](#the-clock). No message arrives at that moment, so the page must count by itself. It disappears if `claimWinAt` is null again.
- **Errors:** `rejected` with `claim_not_available`: Ana has just come back.

### Call mode

- **When:** `view.phase` is `calling`.
- **Shows:** both boards, how many cards are up, and the guesses (`game.messages` only has guesses and the end). No text field, turns or timer.
- **Buttons:** the cards, always. "Make a guess" sends `act` with `guess`. "Give up" and "Leave and report".
- **Errors:** `too_many_messages` after 3 guesses in 30 seconds: "Wait a moment before another guess".

### The warning and the alert

| | The warning, for who writes | The alert, for who receives it |
|---|---|---|
| **When** | `act` gets `may_be_offensive`. Nothing was delivered. | A message of `game.messages` has the `status` `may_be_offensive` |
| **Shows** | A dialog: "This message may be offensive. You can change it, or send it anyway. Ana will see a warning." | Under the message of Ana: "This may be offensive. If you want, you can leave and report it." Under your own, only "Sent with a warning". |
| **Buttons** | "Change it" goes back to the text, which is still there. "Send it anyway" repeats the action with `sendAnyway: true`. | "Leave and report" opens the next dialog |

### Give up, or leave and report

Both are in the menu while `room.state` is `playing`. There is no "Leave" as today, because a game with a friend doesn't wait.

| | Give up | Leave and report |
|---|---|---|
| **Shows** | A dialog: "Give up? Ana wins this game." | A dialog: "Leave and report Ana? The game ends and nobody wins. We can read what Ana wrote in this game." The reason: "Offensive messages" (`offensive`), "Doesn't play fair" (`unfair`), or none. |
| **Buttons** | "Keep playing". "Give up" sends `act` with `surrender`. | "Keep playing". "Leave and report" sends `report` with `{ reason }`, which ends the game. After its `ok: true`, it sends `leave`, which takes the person out of the room. |
| **Errors** | `rejected` with `game_ended`: close the dialog | `not_available`: there is no game, because somebody else has joined or nobody has started |

### The end with a friend

- **When:** `room.state` is `ended`. It is today's `EndingScreen`, with the name of the friend.
- **Shows** what happens with the rematch:

| Situation | Text | Button |
|---|---|---|
| Nobody has asked | | "Play again" sends `rematch` |
| `rival.wantsRematch` | "Ana wants to play again" | "Play again" sends `rematch`, and both choose |
| `player.wantsRematch` | "Waiting for Ana" | |
| `room.rival` is null | "Ana left the room" | "Copy the link", to play with somebody else |

- "Report Ana" is also here, with the same dialog. It sends `report`, and the game stays as it ended. So nobody avoids a report by giving up first.
- `room.closesAt` says when the room closes: "The room closes in 28 minutes". Count with [the clock of the server](#the-clock).
- "Home" sends `leave`.
- **Keep this screen** if the room closes, only without "Play again". The room closes 30 minutes after the end. If somebody new joins after Ana left, a new game arrives by itself. Don't take the final screen away: show "Somebody joined" and a button to go on.
- **Errors:** `not_available`: Ana has just left.

### The rival has stopped

It is built for the simple rival (`failed` in `app/step.ts`). For the AI:

- **When:** `game.rival.type` is `ai` and `hasStopped` is true: three failed tries, or it can't play today (`isResting`).
- **Shows:** "The AI isn't answering. Nothing was lost. You can also come back within 24 hours." If `isResting`: "The AI is resting until tomorrow. Go on with the simple rival, or come back tomorrow, within 24 hours."
- **Buttons:** "Try again" sends `rivalChoice` with `tryAgain`. "Go on with the simple rival" sends it with `simple`: the same character and cards, until the end.
- **Errors:** `not_available`: it has already changed in another place.

The person can still move cards. While `isResting` is true, "Try again" would stop at once again. So show the simple rival as the main button.

### Report an answer of the AI

- **When:** `game.hasAiAnswers` is true, during the game or up to 1 hour after its end. It stays true if the simple rival has taken over. Many people will only notice a wrong answer at the end, when they see the character.
- **Shows:** a small button next to each answer to one of your questions: a text of the rival that is also in `answers` of an entry of `view.history` with `side: "player"`. "I don't know" and a request for a clearer question can't be reported.
- **Buttons:** a dialog, "Report this answer? We can read your question and the answer", and "Report", which sends `report` with `{ messageId, reason: "wrong_answer" }`. Then, "Thank you". The game goes on. Reporting the same one twice changes nothing.
- **Errors:** `not_available`: that message isn't an answer. `game_not_found`: the game was already deleted.
- **On the final screen** there is no chat, and the entries of `summary.history` don't have the id of the message. Go through `game.messages` and the history in order, as `apps/server/src/games/answers.ts` does.

### The room closed

The other problems of the connection [are built](architecture.md#when-the-connection-is-lost). `app/ClosedPage.tsx` still shows this one as a lost game.

- **When:** `closed` is `room_closed` or `room_not_found`.
- **Shows:** "The room has closed." If the final screen is there, only this line on it.
- **Buttons:** "Home".

### What happens with what you write

The brief asks to tell it, and no screen does. A link on the home screen and in "Create a room" opens a dialog:

- OpenAI receives the messages of the games against the AI, and checks the messages and nicknames between friends. It can keep them for up to 30 days.
- The chat is deleted with the game or the room. We can only read what somebody reports, and we delete it after 30 days.

## 5. The error codes that are missing

The others [are built](architecture.md#the-web-app-and-the-server). These have the text "That isn't possible now." in `app/refusals.ts` until their step. The texts go in `i18n`, one for each language, with the same keys. The type check fails if one is missing, and a test fails if a text has a number in digits: numbers come as parameters.

| Code | When | Text | What the page does |
|---|---|---|---|
| `room_not_found` | No open room has this code, or the person isn't in it | "There is no open room with this code. Check it with your friend." | Stays in the form, or goes home after `watch` |
| `room_full` | The room already has two people | "This room is full." | Stays in the form |
| `offensive_nickname` | The nickname may be offensive, or has a link | "Choose another nickname. This one may be offensive or has a link." | Next to the nickname |
| `no_ai_games_left` | An account has used its games of today. A guest has used theirs. Or the guests or the accounts of their network have used all of today. | "You have no games left against the AI today. The simple rival has no limit." For a guest: "Sign in to play more games against the AI. The simple rival has no limit." | [No AI today](#no-ai-today) |
| `ai_budget_spent` | The app has spent the money of the day, in UTC | "The AI is resting until tomorrow. The simple rival still plays." | The same |
| `not_available` | It depends on the message. In `POST /api/games`: this server has no AI. In the others: too early or too late. | "The AI isn't available now." In the others: "That isn't possible now." | Shows what the last message says |
| `may_be_offensive` | OpenAI says that the text may be offensive | [The warning](#the-warning-and-the-alert) | |
| `link_not_allowed` | The text has a link | "Messages can't have links." | Keeps the text |
| `not_admin` | Somebody who isn't the admin sent `start` | "Only the person who runs the room can start the game." | Nothing else |
| `rejected`, with `claim_not_available` | The friend has come back | "Your friend is back." | Nothing else |

## 6. What would look wrong with today's screens

| Today | Where | What to do | Step |
|---|---|---|---|
| After choosing, the screen still offers to choose, because the game waits for the friend | `screen` in `app/GameApp.tsx` | The table of [Choose and start](#choose-and-start) | 5 |
| The code has 6 letters or numbers. The example has 4, and the field takes 8. | `home.codePlaceholder`, and the field in `app/HomeScreen.tsx` | `ROOM_CODE_LENGTH`, and an example such as 7KD2MX | 5 |
| "The rival" for a friend with a name | `chat`, `end` and `surrender` in `i18n` | The name as a parameter | 5 |
| "The game was left, so it counts as a loss" also when Ana claimed the win | `reasonKey` in `app/EndingScreen.tsx` | Another text for `claimed`: "You were away, and Ana claimed the win" | 5 |
| When a friend leaves after the end, their name is gone from the final screen | `apps/server/src/rooms/messages.ts:54` | Keep the last name that arrived for this game | 5 |
| Nothing in the chat says that Ana moved cards. Only the games against a rival have that line. | `apps/server/src/games/sides.ts:46` | The board shows it. For a screen reader, compare `view.other.down` with the last message. | 5 |
| There is never "Ana is typing" | `apps/server/src/rooms/messages.ts:55` | Nothing. It was decided. | 5 |
| Nothing says that the time of a step is over. The turn only changes. | `apps/server/src/games/match.ts:59` | If `missedTurns` grows in `view.own` or `view.other`: "Your time is over" or "Ana's time is over" | 6 |
| In call mode, the page would show "Lower the cards" or "Rival's turn", and the cloth of the turn on the board | `stepOf` in `app/step.ts`, `TURNS` in `app/GameHeader.tsx`, `turn` in `app/board/GameBoard.tsx` | A step of its own, and `turn: null` for the board | 6 |
| "If you're wrong, your turn ends" is false in call mode, and the first line of the chat too | `guess` and `game.intro` in `i18n` | Other texts when `view.callMode` | 6 |
| After a report, the title says "It's a draw" | The title in `app/EndingScreen.tsx` | "The game is over" when `reason` is `reported` | 7 |
| The mark of an offensive message isn't drawn | `app/chat/MessageList.tsx` | [The alert](#the-warning-and-the-alert) | 7 |
| The history of the final screen has the same text without the mark | `packages/core/src/protocol/view.ts:23` | Nothing. The person has already seen it. | 7 |

## 7. What to check at the end

With `docker compose up --build`, a key of OpenAI, and two browsers that don't share cookies: a normal window and a private one are enough. One of them in another language, and one with the size of a phone.

**Against a rival**

- [ ] A whole game against the simple rival, and another one against the AI. "Play again" changes who starts.
- [ ] Reload in the middle of a question. The chat, the cards and the turn are the same.
- [ ] Search for the character of the rival in the messages of the browser's tools, before the end. It is only one of the 24 cards.
- [ ] Stop the server with `docker compose stop server`, and start it again. The line about the connection appears and goes away, and the game goes on.
- [ ] With `AI_DAILY_USD=0`, the AI rests until tomorrow, and the page offers the simple rival.
- [ ] Report an answer. To see it with `npm run reports`, play with the server of `npm run dev:server`, because that command reads its database.

**With a friend**

- [ ] Create a room, send the link, join, choose, start, and play until somebody guesses. Each one sees their own side: "You" is always the one who looks.
- [ ] A wrong code, a full room, and a nickname with a link.
- [ ] Close one browser while playing. The other one sees it, and can claim the win after 2 minutes. If the first one comes back before, it can't. Close the admin's browser before the start: after 2 minutes, the friend can start.
- [ ] With a timer of 1 minute, do nothing. Change the clock of one computer by an hour: the countdown is still right.
- [ ] A game in call mode, with a wrong guess that both see.
- [ ] A rude message: the warning, change it, send it anyway, the alert, and leaving with a report.
- [ ] Give up, a rematch, and a friend who leaves the final screen.
- [ ] Open the same room in a second tab. It asks first, and with "Play here" the first tab stops. The friend notices nothing for more than a moment.

**Everything else**

- [ ] What [step 8](#step-8-accounts) says about accounts, and using all the games against the AI of a guest and of an account.
- [ ] The three languages, a phone, the keyboard only, and `npm run test:e2e`, which also checks the accessibility.
