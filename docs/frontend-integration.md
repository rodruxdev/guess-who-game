# Connect the web app with the server

The server already runs every game: against the AI, against the simple rival and between friends. The web app has the three, and [architecture.md](architecture.md#the-web-app-and-the-server) explains how. This document has everything that is missing: the accounts, and what to check at the end.

It is for the owner, and for the agent that builds the screens. When something is built, move what is still useful to [architecture.md](architecture.md) and delete it here. This file disappears at the end.

Paths that start with `app/`, `session/` or `i18n/`, and `App.tsx`, are in `apps/web/src`.

## 1. The step that is missing

Only step 8 is missing. Nobody has played yet with a key of OpenAI. The AI and its check of offensive messages were small fake ones, so both wait for [the owner](#3-what-to-check-at-the-end). The game needs the server now, so don't run `npm run deploy`: GitHub Pages only has files, and there the game couldn't start.

Step 8 also has the checks of [`CLAUDE.md`](../CLAUDE.md), and updates `docs/architecture.md` and the README if they say something else.

**The hosting** isn't chosen yet. Either it can send `/api` and `/socket.io` of one domain to the server, or only the nginx container is public and the server is private behind it. nginx already passes both, and it looks for the address of `server` only when it starts. So after creating that container again, restart `web` too. `PROXIES` is how many proxies are in front of the server, and the hosting may add one more.

### Step 8: accounts

Everything about accounts is here, except their lines in [section 2](#2-the-error-codes-that-are-missing).

- **Files:** `session/requests.ts`, `app/HomeScreen.tsx`, a new `app/AccountDialog.tsx`, and `i18n`, where `soon` disappears. `app/NoAiDialog.tsx` gets [two other texts](#2-the-error-codes-that-are-missing) for `no_ai_games_left`.
- **Already there:** the text of each refusal in `app/refusals.ts`, `app/ui/Dialog.tsx`, and `app/ui/SendButton.tsx`, which waits while nothing can be sent. When a button can lose something, the safe one is orange and goes first.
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

## 2. The error codes that are missing

The others [are built](architecture.md#the-web-app-and-the-server). The texts go in `i18n`, one for each language, with the same keys. The type check fails if one is missing, and a test fails if a text has a number in digits: numbers come as parameters.

| Code | When | Text | What the page does |
|---|---|---|---|
| `no_ai_games_left` | An account has used its games of today. A guest has used theirs. Or the guests or the accounts of their network have used all of today. | Built for everybody, without the word "today" and without signing in. In step 8, for an account: "You have no games left against the AI today. The simple rival has no limit." For a guest: "Sign in to play more games against the AI. The simple rival has no limit." | The dialog that is there, and for a guest also "Sign in to play more" |

## 3. What to check at the end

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
- [ ] A rude message, with the real key of OpenAI: the warning, change it, send it anyway, the alert, and leaving with a report. Without a key, the server checks nothing.
- [ ] A report after the end. `npm run reports` shows both, with the server of `npm run dev:server`.
- [ ] Give up, a rematch, and a friend who leaves the final screen.
- [ ] Open the same room in a second tab. It asks first, and with "Play here" the first tab stops. The friend notices nothing for more than a moment.

**Everything else**

- [ ] What [step 8](#step-8-accounts) says about accounts, and using all the games against the AI of a guest and of an account.
- [ ] The three languages, a phone, the keyboard only, and `npm run test:e2e`, which also checks the accessibility.
