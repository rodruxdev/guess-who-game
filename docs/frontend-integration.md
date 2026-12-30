# Connect the web app with the server

The server already runs every game: against the AI, against the simple rival and between friends. The web app has the three, and [architecture.md](architecture.md#the-web-app-and-the-server) explains how. This document has everything that is missing: the steps, the screens and the errors.

It is for the owner, and for the agent that builds the screens. When something is built, move what is still useful to [architecture.md](architecture.md) and delete it here. This file disappears at the end.

Paths that start with `app/`, `session/` or `i18n/`, and `App.tsx`, are in `apps/web/src`.

## 1. What is already there

Use these for the next steps:

| What you need | Where it is |
|---|---|
| Send any message | `send` of `session/connection.ts`. `session/gameSession.ts` gives each one to the screens as a function, and the next ones go there too. |
| Send an action and show why it was refused | `app/useActions.ts` |
| A setting of a room | `newRoom` of the session already accepts all of them. `app/CreateRoom.tsx` sends `timerMinutes: null` and `callMode: false`, and has a place for their fields after the language. `app/WaitingRoom.tsx` shows the settings in a list. |
| A countdown | `useSecondsLeft` and `clockText` of `app/timeLeft.ts` |
| The name of the friend in a text | A key that ends in `_friend`, and `useGameTexts` of `app/friend.ts` |
| What the friend did, compared with the message before | `app/shown.ts` |
| The text of a refusal | `app/refusals.ts`. The codes of [section 5](#5-the-error-codes-that-are-missing) are already there, with a simpler text. |
| A button that waits while nothing can be sent | `app/ui/SendButton.tsx` |
| A page for a game that can't go on | `app/ClosedPage.tsx` |

What the browser must never do:

- **Choose or know the character of the rival.** It arrives in `view.other.secret` when the game has ended, and it is null before.
- **Apply the rules.** It doesn't call `applyAction` or `applyPlayerAction`. It sends the action, and draws the next `game` message. To know which buttons to show, it reads fields that the server has already worked out, such as `view.toAct`, `view.canGuess`, `view.requestsLeft` and `view.own.canSurrender`.
- **Use its own clock for a deadline.** The clock of a computer can be wrong. [The countdowns](architecture.md#the-countdowns) explains how to count.
- **End a step because its time is over.** The countdown stops at zero, and the server says what happens next.

## 2. What the messages say

The exact fields are in [`packages/core/src/protocol`](../packages/core/src/protocol/index.ts), and `apps/server/play` is a complete client of all of them for the terminal, in few lines.

- **In a room, `room` and `game` have the same version**, and `room` arrives first.

## 3. The steps

Each step can be a pull request of its own, and the app works after each one. The first five are built. Nobody has played yet with a key of OpenAI: the AI was a small fake one, so this waits for [the owner](#7-what-to-check-at-the-end). The game needs the server now, so don't run `npm run deploy`: GitHub Pages only has files, and there the game couldn't start.

Every step also has the checks of [`CLAUDE.md`](../CLAUDE.md), and updates `docs/architecture.md` and the README if they say something else.

| Step | What works after it |
|---|---|
| [6. Timer and call mode](#step-6-timer-and-call-mode) | The two settings of a room that are left |
| [7. Offensive messages and reports](#step-7-offensive-messages-and-reports) | The warning, the alert, and leaving with a report |
| [8. Accounts](#step-8-accounts) | Signing in, and the totals |

**The hosting** isn't chosen yet. Either it can send `/api` and `/socket.io` of one domain to the server, or only the nginx container is public and the server is private behind it. nginx already passes both, and it looks for the address of `server` only when it starts. So after creating that container again, restart `web` too. `PROXIES` is how many proxies are in front of the server, and the hosting may add one more.

### Step 6: timer and call mode

A choice in [create a room](#create-a-room), a line for each setting in `app/WaitingRoom.tsx`, a countdown in `app/GameHeader.tsx`, and [call mode](#call-mode), which changes `app/step.ts`, `app/GameScreen.tsx` and `app/board/GameBoard.tsx`.

**Easy to get wrong:** `view.toAct` is null in call mode, and `view.turn` means nothing. When a countdown gets to zero, the message of the server can take one or two seconds more.

**It is finished when** a missed turn, a claimed win and a call game with a wrong guess work in two browsers.

### Step 7: offensive messages and reports

[The warning and the alert](#the-warning-and-the-alert), and [the report of a friend](#leave-and-report), in `app/chat/MessageList.tsx`, `app/GameScreen.tsx`, `app/GameDialogs.tsx` and `app/Rematch.tsx`. The dialog about what happens with what you write already tells what we do with a report.

**Easy to get wrong:** the warning must keep the text and the action. "Send anyway" repeats the same `act` with `sendAnyway: true`. Don't send it from the start: it changes nothing, because the server decides the mark.

**It is finished when** both sides see it with a real key of OpenAI. Without a key, the server checks nothing.

### Step 8: accounts

Everything about accounts is here, except their lines in [section 5](#5-the-error-codes-that-are-missing).

- **Files:** `session/requests.ts`, `app/HomeScreen.tsx`, a new `app/AccountDialog.tsx`, and `i18n`, where `soon` disappears. `app/NoAiDialog.tsx` gets [two other texts](#5-the-error-codes-that-are-missing) for `no_ai_games_left`.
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
- **The friend** is `room.rival.name`, or the text "Guest" if it is null. After they leave, `friend` of `app/shown.ts` still has the name. Here the friend is called Ana.
- **Every button that sends something** stays blocked until the reply, so nobody sends it twice.
- **Errors** only names the special ones. Any request can also fail with `too_many_requests`, `server_error` or `unreachable`, a new game or room with `server_full`, and any socket message with `too_many_messages`, `server_error` or no reply. Those already have their texts in `app/refusals.ts`.
- Texts in quotes are proposals in English. `design/system.md` has the rules of the design: when a button can lose something, the safe one is orange and goes first.

### Create a room

It already has the language of the chat and the nickname. What is missing: the minutes for each step (none, or `TIMER_MINUTES`) and call mode. With call mode, the timer is none. `newRoomSchema` refuses both together, and then the server only says `invalid_request`, without the reason.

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

### Leave and report

- **When:** in the menu, next to "Give up", while `room.state` is `playing`.
- **Shows:** a dialog: "Leave and report Ana? The game ends and nobody wins. We can read what Ana wrote in this game." The reason: "Offensive messages" (`offensive`), "Doesn't play fair" (`unfair`), or none.
- **Buttons:** "Keep playing". "Leave and report" sends `report` with `{ reason }`, which ends the game. After its `ok: true`, `leaveRoom` of the session takes the person out of the room and goes home.
- **Errors:** `not_available`: there is no game, because somebody else has joined or nobody has started.
- **After the end:** "Report Ana" is on the final screen too, with the same dialog. It sends `report`, and the game stays as it ended. So nobody avoids a report by giving up first. When somebody new has joined, the report would get `not_available`, so take the button away.

## 5. The error codes that are missing

The others [are built](architecture.md#the-web-app-and-the-server). Until step 7, `may_be_offensive` has the text "This message may be offensive. Write it in another way." in `app/refusals.ts`. The texts go in `i18n`, one for each language, with the same keys. The type check fails if one is missing, and a test fails if a text has a number in digits: numbers come as parameters.

| Code | When | Text | What the page does |
|---|---|---|---|
| `no_ai_games_left` | An account has used its games of today. A guest has used theirs. Or the guests or the accounts of their network have used all of today. | Built for everybody, without the word "today" and without signing in. In step 8, for an account: "You have no games left against the AI today. The simple rival has no limit." For a guest: "Sign in to play more games against the AI. The simple rival has no limit." | The dialog that is there, and for a guest also "Sign in to play more" |
| `may_be_offensive` | OpenAI says that the text may be offensive | [The warning](#the-warning-and-the-alert) | |

## 6. What would look wrong with today's screens

| Today | Where | What to do | Step |
|---|---|---|---|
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
