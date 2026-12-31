# What to check before the game is online

The web app has all its screens, and [architecture.md](architecture.md#the-web-app-and-the-server) explains them. This is only what a person has to try by hand. When it is done, this file can go away.

You need `docker compose up --build` with a key of OpenAI and [an email server](../README.md#links-by-email), and two browsers that don't share cookies: a normal window and a private one are enough. One of them in another language, and one with the size of a phone. The game needs the server, so don't run `npm run deploy`: GitHub Pages only has files.

**An account**

- [ ] Start a game as a guest, leave it, and ask for a link. Open it in the same browser: you are signed in, and "Continue game" is there. The first tab has stopped.
- [ ] Ask for a link in one browser and open it in the other one. Only that one is signed in, without the game.
- [ ] Open an old link: the page says that it doesn't work any more.
- [ ] Finish a game: the results of your account grow. Sign out with an open game, and sign in again: it is still there.
- [ ] Use all the games against the AI, as a guest and with an account.
- [ ] Delete the account. The next link starts a new one, without results.

**Against a rival**

- [ ] A whole game against the simple rival, and another one against the AI. "Play again" changes who starts.
- [ ] In a new private window, the first game against the AI shows what to know before it, and the next one doesn't. An email in a question is refused.
- [ ] Reload in the middle of a question. The chat, the cards and the turn are the same.
- [ ] Search for the character of the rival in the messages of the browser's tools, before the end. It is only one of the 24 cards.
- [ ] Stop the server with `docker compose stop server`, and start it again. The line about the connection appears and goes away, and the game goes on.
- [ ] With `AI_DAILY_USD=0`, the AI rests until tomorrow, and the page offers the simple rival.
- [ ] Report an answer. To see it with `npm run reports`, play with the server of `npm run dev:server`, because that command reads its database.

**With a friend**

- [ ] Create a room, send the link, join, choose, start, and play until somebody guesses. Each one sees their own side: "You" is always the one who looks.
- [ ] One in Spanish and the other in Portuguese: each one reads the questions, the answers and the nicknames in their language.
- [ ] A wrong code and a full room.
- [ ] Close one browser while playing. The other one sees it, and can claim the win after 2 minutes. If the first one comes back before, it can't. Close the admin's browser before the start: after 2 minutes, the friend can start.
- [ ] With a timer of 1 minute, do nothing. Change the clock of one computer by an hour: the countdown is still right.
- [ ] A game in call mode, with a wrong guess that both see.
- [ ] Give up, a rematch, and a friend who leaves the final screen.
- [ ] Open the same room in a second tab. It asks first, and with "Play here" the first tab stops. The friend notices nothing for more than a moment.

**Everything else**

- [ ] The three languages, a phone, the keyboard only, and `npm run test:e2e`, which also checks the accessibility.
