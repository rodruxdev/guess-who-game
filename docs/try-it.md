# Try everything on your computer

How to start the whole game with the real AI and the real emails, and what to try. You only need Docker and two keys. Resend is free, and OpenAI charges for what the AI uses: with the values of this guide, $0.32 each day at most.

## 1. The keys

Never paste a key in a chat or in a commit. They only go in the file `.env`, which Git ignores.

**OpenAI, for the AI rival**

1. In <https://platform.openai.com>, create a project only for the game.
2. In the settings of the project, give it a limit of $5 each month.
3. Create an API key in that project.

**Resend, for the links to sign in**

1. Create an account in <https://resend.com>. You don't need a domain to try it.
2. In "API keys", create one with "Sending access".

Without a domain of yours, Resend only sends to the email of your own account. That is enough here.

## 2. The file `.env`

Create it in the main folder of the project, next to `compose.yaml`, with this text and your two keys:

```sh
# The AI rival.
OPENAI_API_KEY=your-openai-key
# How many dollars it can spend each day, in all the games together.
AI_DAILY_USD=0.16

# The links to sign in.
EMAIL_URL=smtps://resend:your-resend-key@smtp.resend.com
# Without a domain, this address only sends to the email of your Resend account.
EMAIL_FROM="Whox that? <onboarding@resend.dev>"

# Where people can write to you. Everybody sees it in the pages about privacy and for parents.
VITE_CONTACT_EMAIL=
```

All of them are optional. Without one, only that part of the game doesn't work. [The README](../README.md#the-server) has every variable. The ones for the internet, `PUBLIC_URL` and `REPORTS_KEY`, aren't needed here.

## 3. Start it

```sh
docker compose up --build
```

Open <http://localhost:8080>. Always write `localhost`, and not `127.0.0.1`, or signing in fails. Ctrl+C stops it.

After a change in `.env`, stop it and start it again with the same command.

## If something doesn't work

`docker compose logs server` shows what the server says. It never has your keys, your email or what you write.

| What you see | Why |
|---|---|
| The AI isn't available | `OPENAI_API_KEY` is empty. The log also says it. |
| The AI stops in the middle of a game | Look for `The rival failed` in the log. The reason `unauthorized` is a wrong key, and `no_money` is a project without money. |
| There is no "Sign in" button | `EMAIL_URL` or `EMAIL_FROM` is empty |
| "We couldn't send the email" | The key is wrong, or you wrote another email than the one of your Resend account |
| You have no more games against the AI | A guest has 1, an account has 3 each day, and all the guests of a home have 5 each day. To start from zero, use `docker compose restart redis`. This also loses the open games. |

## 4. What to try

Use two browsers that don't share cookies: a normal window and a private one are enough. Put each one in a different language, and make one as small as a phone.

**The first five minutes**

- [ ] A game against the AI. Before the first one, you read what to know about it. Ask three or four questions, and see if the answers are right.
- [ ] Write an email in a question. The game refuses it and says why.
- [ ] In the middle of a game, sign in with your email and open the link. Your game comes with you.
- [ ] A game with a friend, between the two windows, until somebody guesses.
- [ ] The pages "Privacy" and "For parents", at the end of the home screen.

**The account**

- [ ] Open the same link again: the page says that it doesn't work any more.
- [ ] Ask for a link in one browser and open it in the other one. Only that one is signed in, without the game.
- [ ] Finish a game: the results of your account grow. Sign out with an open game, and sign in again: it is still there.
- [ ] Use all the games against the AI, as a guest and with an account.
- [ ] Delete the account. The next link starts a new one, without results.

**Against a rival**

- [ ] A whole game against the simple rival. "Play again" changes who starts.
- [ ] Reload in the middle of a question. The chat, the cards and the turn are the same.
- [ ] Search for the character of the rival in the messages of the browser's tools, before the end. It is only one of the 24 cards.
- [ ] Stop the server with `docker compose stop server`, and start it again with `docker compose start server`. The line about the connection appears and goes away, and the game goes on.
- [ ] With `AI_DAILY_USD=0`, the AI rests until tomorrow, and the page offers the simple rival.
- [ ] Report an answer. To see it with `npm run reports`, play with the server of `npm run dev:server`, because that command reads its database.

**With a friend**

- [ ] Each one reads the questions, the answers and the nicknames in their own language.
- [ ] A wrong code, and a room that is full.
- [ ] Close one browser while playing. The other one sees it, and can claim the win after 2 minutes. If the first one comes back before, it can't.
- [ ] Close the admin's browser before the start: after 2 minutes, the friend can start.
- [ ] With a timer of 1 minute, do nothing in your turn.
- [ ] A game on a call, with a wrong guess that both see.
- [ ] Give up, play again, and a friend who leaves the final screen.
- [ ] Open the same room in a second tab. It asks first, and with "Play here" the first tab stops.

**Everything else**

- [ ] The three languages, a real phone, and the keyboard only.

## 5. How good the AI is

This gives the AI 150 questions with known answers, and costs about $0.10. First try a small part, which costs about 1 cent:

```sh
npm ci --ignore-scripts
npm run evals -- --only questions --type trick --limit-usd 0.02
npm run evals
```

The summary says how many answers were right, how much it cost, and which ones were wrong. [The README](../README.md#measure-the-ai) has the other options.
