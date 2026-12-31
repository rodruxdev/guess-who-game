# Whox that?

A browser game about guessing characters. You and your rival each pick one of the same 24 characters in secret. You take turns asking questions, lower the cards that don't fit, and guess before your rival does.

The board is a 3D scene drawn for this game. It works on desktop and phones, in Spanish, Portuguese and English, with a mouse, touch or keyboard.

## What works

- A full game against an **AI**: questions, answers, guesses, surrender, draws and rematches. It needs a server with a [key of OpenAI](#the-server), and each person has a limit of games. You can report an answer that is wrong.
- The same against the **simple rival**, without a limit. It follows a script and isn't an AI, so it only understands questions about looks, home, abilities and similar facts. If the AI stops in the middle of a game, the simple rival can go on.
- A game with a **friend**, in a room with a code or a link. Nobody writes: one of you chooses a question from a list, and the other one answers "Yes", "No" or "I don't know". Each one reads it in their language. Each step can have a limit of 1, 2 or 5 minutes. If you talk on a call, you can play without the questions and without turns. If your friend goes away, you can wait or claim the win, and after the end you can play again.
- A friend has a nickname from a list of animals.
- **An account**, if the server has [a way to sign in](#let-people-sign-in): with a link by email, Google or GitHub, and never with a password. It gives 3 games against the AI each day, and keeps the wins, losses and draws. What a guest was playing comes along. We don't save the email.
- The server runs the game, so nobody can find the rival's character in the browser. An unfinished game waits there for 24 hours, and a lost connection comes back by itself.
- Without WebGL, a flat board replaces the 3D scene. Without pictures, the cards show names.

The [brief](docs/release-1-brief.md) says what the first release has, and the [backend design](docs/backend-design.md) has the decisions about the server.

## Run it

You need Docker, and Node.js 22.22.2 or later in the 22 line, 24.15 or later in the 24 line, or 26 or later.

The game has three parts: the web app, the server and Redis, where the server keeps the games in progress. Install the packages once, and use one terminal for each of the other commands:

```sh
npm ci --ignore-scripts
docker compose up redis
npm run dev:server
npm run dev
```

Open the address that the last one prints. It ends in `/guess-who-game/`. The names are in this repository, but the pictures need an internet connection.

### Everything with Docker

[Try everything on your computer](docs/try-it.md) is a guide with each step, also for the AI and the emails, and with a list of what to try.

```sh
docker compose up --build
```

This starts the web app at <http://localhost:8080/guess-who-game/>, the server at <http://localhost:3000/health>, and Redis. It doesn't need Node.js. Ctrl+C stops them, and `docker compose down` removes them. Redis keeps nothing on the disk, so stopping it loses the games in progress.

The finished games and the reports are in SQLite, in a volume that stays after `docker compose down`. To delete it too, use `docker compose down --volumes`.

If a port is busy, choose another one with `WEB_PORT`, `SERVER_PORT` or `REDIS_PORT`: `WEB_PORT=9000 docker compose up`.

Each container has a limit of memory and of processor. The memory limit always works. The processor limit only works where Docker is allowed to control the processor. Without that, as in some rootless installations, Docker shows a warning and ignores the limit.

### The server

The server only accepts a page of its own address. So the web app of `npm run dev` passes to the server what the browser sends to `/api` and `/socket.io`. In Docker, nginx does the same. If your server isn't in the port 3000, say it to the web app: `SERVER_PORT=3005 npm run dev`.

The server reads these variables, and the ones to [let people sign in](#let-people-sign-in). The last two have no default, and without them it doesn't start. For work on your computer, the commands of this page already give them: a file `apps/server/whox-that.db`, which Git ignores, and a key that isn't secret.

| Variable | What it is | Default |
|---|---|---|
| `PORT` | The port of the server | `3000` |
| `HOST` | The address where it listens | `127.0.0.1` |
| `REDIS_URL` | Where Redis is. A service online gives an address with a user, a password and encryption, such as `rediss://user:password@redis.example:6379`, and then it is a secret. Write `@` as `%40` inside the user or the password, and other symbols in the same way. Give it a maximum of memory (`maxmemory`), as `compose.yaml` does: then the server stops new games [before it is full](docs/architecture.md#limits), and the open ones go on. | `redis://127.0.0.1:6379` |
| `LOG_LEVEL` | How much it logs: `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent` | `info` |
| `OPENAI_API_KEY` | A secret. With it, the AI can play, which costs money. [Do this](#before-the-ai-is-online) before the game is online. `docker compose up` also takes it from the file `.env`. | The AI doesn't play |
| `AI_DAILY_USD` | How many dollars the AI can spend each day, in all the games together. After that, new games can't have it until the next day in UTC. The ones that have already started can go on until twice this amount. With `0`, the AI doesn't play. Each person also has [a limit of games](docs/architecture.md#ai-games-of-each-person). | `0.16`, about $5 per month |
| `OPENAI_BASE_URL` | Where OpenAI is. The tests put a fake one there. | `https://api.openai.com/v1` |
| `PROXIES` | How many proxies of ours are in front of the server, from 0 to 9. Some [limits](docs/architecture.md#limits) need the address of each person, and a proxy hides it. With a wrong number, everybody shares those limits, or anybody can avoid them. | `0` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Where the server sends [how it works](#see-how-the-server-works), such as `http://127.0.0.1:4318` | It sends nothing |
| `OTEL_EXPORTER_OTLP_HEADERS` | A secret. What that address asks for to let the server in, such as `Authorization=Basic%20abc`. | None |
| `DATABASE_URL` | Where SQLite is. A file, such as `file:/data/whox-that.db`, or a hosted database, such as `libsql://database.example?authToken=...`. An address with `https:` also works. The token is a secret. | |
| `REPORTS_KEY` | A secret that encrypts the reports: 32 bytes in base64. `openssl rand -base64 32` makes one. It also signs the cookies of the accounts and makes [the code that replaces each email](docs/architecture.md#signing-in), so the server doesn't start with the key for development if `PUBLIC_URL` is on the internet. With `NODE_ENV=production`, as in the image of Docker, it doesn't start either without a `PUBLIC_URL`. **Keep a copy in a safe place, such as a password manager.** If you change or lose it, nobody can read the reports that it encrypted, and everybody has to sign in again. A link by email then can't find the account of before, and starts a new one without its totals. Google and GitHub still find it. | |

The web app reads one more, only when it is built. So `npm run build` and `npm run dev` need it in the terminal, and `docker compose up --build` also takes it from the file `.env`.

| Variable | What it is | Default |
|---|---|---|
| `VITE_CONTACT_EMAIL` | The email where people can write to you. Everybody can read it in the pages [Privacy and For parents](#before-the-game-is-online). | The pages say that there is no contact address yet |

### What the server needs

**Memory: 256 MB.** It uses about 100 MB when it starts and 85 MB without players. With 300 games and 100 rooms at the same time, it was 200 MB. Some tools show up to 190 MB at the start. The difference is files that the system keeps there and takes away when it needs the memory. The objects of the server can use 128 MB. If you give it much more memory and many people play, raise that number in the last line of `apps/server/Dockerfile`.

**Commands of Redis.** Many services count them, and the free plans have a limit each month. Some also count the ones inside of a script. We measured both with a real Redis:

| What | Commands | Also inside of the scripts |
|---|---|---|
| One server for 30 days without players, however often the hosting asks for `/health` | 190,000 | 207,000 |
| The same, with [Grafana](#see-how-the-server-works) | 216,000 | 233,000 |
| A game against the simple rival | 200 | 700 |
| A game with a friend | 400 | 1,300 |
| A room where somebody stays connected without playing, each day | 11,500 | 34,000 |

So with 500,000 commands a month, one server has enough for about 750 games with a friend, or 1,500 against the simple rival. If the service also counts inside of the scripts, for 220 or 400. We didn't measure a game against the AI: it needs two more commands for each call to OpenAI. [The architecture](docs/architecture.md#what-redis-has) says what each part costs.

### Before the game is online

The pages `/guess-who-game/privacy/` and `/guess-who-game/parents/` say what the game does with the data of the people. They are drafts, and say it in their first line.

1. Build the web app with `VITE_CONTACT_EMAIL`.
2. Ask OpenAI for zero data retention: [the next part](#before-the-ai-is-online) says why.
3. Write in the page about privacy which companies have the server and its data, which one sends the emails, and for how long they keep the logs and the emails. Today it says that the server isn't chosen yet.
4. Ask a lawyer to check both pages, in the three languages. The texts are in `apps/web/src/app/pages/texts`.
5. If something else than the nginx of this repository serves the pages, tell it to add the headers of `apps/web/nginx.conf`. The most important rules are [already in the pages](docs/architecture.md#what-a-page-may-do).
6. Then turn off the line of the draft: `IS_DRAFT` in `apps/web/src/app/pages/draft.ts`. Change `LAST_CHANGE` there too.

### Before the AI is online

Children may play, so ask OpenAI for **zero data retention** for your project. Then it doesn't keep what people write. [Its guide about people under 18](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance) asks for it before it receives personal data of children.

The server always sends `store: false`, but that isn't the same: OpenAI can still keep the texts for up to 30 days, to look for abuse. The game says so in "What happens with what you write" and in the pages about privacy and for parents. When OpenAI accepts, change those texts.

### Let people sign in

Without these variables, everyone plays as a guest. Each way to sign in needs its two variables, and the server doesn't start with only one of them. `docker compose up` also takes them from the file `.env`. For `npm run dev:server`, they must be in the terminal.

| Variable | What it is |
|---|---|
| `PUBLIC_URL` | The address of the web app in the browser, without a path, such as `https://game.example`. With `docker compose up` it is already `http://localhost:8080`. For `npm run dev`, write `http://localhost:5173`. Always open the game with this address: with `127.0.0.1` instead of `localhost`, signing in fails. On the internet, write it also if nobody can sign in: with `https`, [the cookies](docs/architecture.md#who-is-asking) are safer. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From Google. The second one is a secret. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | From GitHub. The second one is a secret. |
| `EMAIL_URL` | A secret: the email server with its user and password, such as `smtps://user:password@smtp.example`. Write `@` as `%40` inside the user or the password, and other symbols in the same way. |
| `EMAIL_FROM` | Who sends the emails, such as `The game <game@game.example>` |

**Google**

1. Open the [Google Cloud console](https://console.cloud.google.com/) and create a project.
2. In "Google Auth Platform", write the name of the app and an email for questions. Choose "External" users.
3. In "Clients", create a client of the type "Web application".
4. In "Authorized redirect URIs", add the address where Google sends people back. It is the `PUBLIC_URL` and `/api/auth/callback/google`: `http://localhost:8080/api/auth/callback/google` for `docker compose up`, `http://localhost:5173/api/auth/callback/google` for `npm run dev`, and `https://game.example/api/auth/callback/google` on the internet.
5. Copy the client ID and the client secret.
6. The app can stay in testing. It only asks for the name and the email, so anybody can sign in, without a list of people, a warning or a review. See "The only exception" in [the help of Google](https://support.google.com/cloud/answer/15549945).

**GitHub**

1. In GitHub, open Settings, "Developer settings", "OAuth Apps", and create one.
2. In "Homepage URL", write the `PUBLIC_URL`.
3. In "Authorization callback URL", write the same address as for Google, but with `github` at the end: `http://localhost:8080/api/auth/callback/github` for `docker compose up`. An app of GitHub has only one of these, so make another app for each of the others.
4. Create a client secret, and copy it with the client ID.

**Links by email**

These are the steps for [Resend](https://resend.com). Its free plan sends 100 emails a day. Any other service with SMTP also works.

**To try it on your computer,** you don't need a domain. But then Resend [only sends to the email of your own account](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain).

1. Do steps 3 and 4 of the next list, and write `EMAIL_URL` in the file `.env` at the root. Also write `EMAIL_FROM=Whox that? <onboarding@resend.dev>`. Then run `docker compose up --build`.
2. Open <http://localhost:8080>, start a game and leave it. Choose "Sign in", and write the email of your account of Resend.
3. Open the link of the email in the same browser. You are signed in, and "Continue game" is there. If the email isn't there, look in the spam.

**For everybody,** you need a domain:

1. In "Domains", add your domain. Resend gives you some lines for its DNS, which prove that it is yours. Without them, it sends nothing.
2. In the configuration of the domain, leave the tracking of opens and clicks off. It changes the links.
3. In "API keys", create one that can only send emails ("Sending access").
4. Write `EMAIL_URL=smtps://resend:<the API key>@smtp.resend.com`. The user is always `resend`. The port is 465 if you don't write one, and the connection is always encrypted.
5. In `EMAIL_FROM`, use an address of that domain.

The game never saves the email of a person, but Resend [keeps what it sends for 30 days](https://resend.com/docs/knowledge-base/account-quotas-and-limits), with the address.

### Play in a terminal

There is also a small client for the terminal, to try the server without a browser. It is only a tool for development. With the server running, use one terminal for each person:

```sh
npm run play
npm run play -- --as friend
```

You can play against the simple rival or the AI, create a room, or join one with its code. The AI needs a server with `OPENAI_API_KEY`. Against a rival, what you write is a question or an answer. With a friend, nobody writes. Commands start with `/`. `/help` shows the ones that you can use at that moment:

| Command | What it does |
|---|---|
| `/choose 5` | Chooses your character, by the number of its card |
| `/start` | The admin of a room starts the game |
| `/guess 5` | Guesses your rival's character |
| `/questions hair`, `/ask 12` | With a friend: shows the ready-made questions of a topic, and asks one of them by its number |
| `/yes`, `/no` | With a friend: answers the question |
| `/accept`, `/better` | Against a rival: accepts the answer, or asks for a better one. You can add a text to `/better`. |
| `/dontknow` | Says that you don't know |
| `/clarify` | Against a rival: asks for a clearer question. You can add a text. |
| `/lower 3 12`, `/raise 3` | Lowers or raises cards |
| `/end` | Ends your turn |
| `/cards` | Shows your cards |
| `/claim` | Wins, when your friend doesn't play for a while |
| `/report` | Against the AI: reports its last answer, and the game goes on |
| `/giveup` | Loses the game |
| `/tryagain`, `/simple` | When the AI has stopped: asks it again, or goes on with the simple rival |
| `/rematch`, `/leave` | Plays again, or goes back to the menu |
| `/quit` | Closes the client. The next time, it offers to go on. |

Enter without a text shows what the game waits for, and how long is left.

`--as` says who you are, so two terminals can be two people. The client keeps the cookie of each person in the temporary folder of the system, in a file that only you can read, and nothing else. `--server` changes the address of the server, which is `http://127.0.0.1:3000` by default.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the web app for development. It needs the server. |
| `npm run dev:server` | Starts the server, and starts it again after each change in its code or in the core |
| `npm run play` | Plays in the terminal against the server, which must be running |
| `npm run build` | Checks types and builds into `apps/web/dist` and `apps/server/dist` |
| `npm run preview` | Serves the built version locally. It needs the server too. |
| `npm run lint` | Runs ESLint; warnings fail, and so does an import that crosses the borders between packages or folders |
| `npm run typecheck` | Checks types only |
| `npm test` | Runs the tests once |
| `npm run test:watch` | Runs the tests on every change |
| `npm run coverage` | Runs the tests with a coverage report |
| `npm run test:server` | Builds the server and tests it with a real Redis and a new SQLite. It needs Docker. |
| `npm run test:e2e` | Builds the web app and the server and plays in a real browser, with a real Redis and with limits so the computer stays usable. It needs Docker. |
| `npm run test:e2e:ci` | The same without limits; it only runs in CI |
| `npm run evals` | Measures how well the AI plays, with the real OpenAI. It costs money, so only the owner runs it. |
| `npm run tables` | After a change in `tables.ts` or `accountTables.ts` of `apps/server/src/data`, writes the SQL that changes the real tables. Commit it too. |
| `npm run reports` | Shows the answers of the AI that people reported, already decrypted |
| `npm run grafana` | Sends the charts and the alerts to [Grafana Cloud](#in-grafana-cloud) |
| `npm run deploy` | Publishes `apps/web/dist` to GitHub Pages; build first. **Don't use it now:** there is no server there, so nobody could start a game. |

The browser tests in `apps/web/e2e` play on the real 3D board with the built server, against the simple rival and between two friends, sign in with a link from a small email server of their own, and check accessibility. They use their own ports and remove their Redis at the end. Before the first run, install their browser. The variable keeps the browsers that other projects use:

```sh
PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install --only-shell chromium
```

GitHub Actions runs lint, type check, tests, server tests and build only when you add the `run-ci` label to a pull request, and the browser tests only with the `run-e2e` label.
New commits and merges don't start them. To run one again, remove its label and add it back.

[`CLAUDE.md`](CLAUDE.md) has the agreements for working on this project.

### Measure the AI

`npm run evals` asks the AI the questions of `apps/server/evals/questions.json` and plays some games against the simple rival. It needs an OpenAI key in a file `.env` at the root, which Git ignores:

```sh
OPENAI_API_KEY=sk-...
```

It shows an estimate of the cost before the first call, and stops before it goes over the limit. It also stops if the key is wrong or the project has no money. You can stop it with Ctrl+C and keep the results so far. Options go after `--`, as in `npm run evals -- --level facts --only questions`:

| Option | What it does | Default |
|---|---|---|
| `--level` | What the AI knows: `names`, or `facts` to add our 12 facts of each character | `names` |
| `--only` | `questions` or `games` | both |
| `--language` | `es`, `pt` or `en` | all |
| `--type` | One type of question, such as `looks` or `trick`. Not with `--only games`. | all |
| `--games` | How many games. Not with `--only questions`. | `6` |
| `--limit-usd` | The most it can spend, in dollars | `0.50` |

The summary goes to the screen, and everything else to a file in `apps/server/evals/results`, which Git also ignores. The file is saved after each question and each game, and says if the run finished. To improve the AI, change `apps/server/src/ai/prompts.ts` and its `PROMPT_VERSION`, and compare two runs.

### Read the reports

`npm run reports` shows the reports of the last 30 days: the date, the reason, the language, the question, the answer and the character that the AI had. Without anything else, it reads the database of `npm run dev:server`. To read the real ones, put the `DATABASE_URL` and the `REPORTS_KEY` of that server in a file `.env` at the root, and remove them afterwards. The first line says which database it is reading. If no server has used that database yet, the answer is `no such table`.

### See how the server works

The server can send its numbers, its logs and what it did for each request to [Grafana](https://grafana.com/), a website that shows them in charts. They never have anything private. [`docs/architecture.md`](docs/architecture.md#monitoring) explains what is there.

#### On your computer

It is optional and needs Docker. The first time, it downloads about 1 GB, and then it can use up to 2 GB of memory. Use one terminal for each command:

```sh
docker compose --profile monitoring up redis grafana
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318 npm run dev:server
```

Open <http://localhost:3001>. It takes about a minute to start, and the numbers arrive once a minute. The first page has the charts. For the rest, open "Explore" in the menu, and choose "Loki" for the logs or "Tempo" for the traces.

Ctrl+C stops it, and `docker compose --profile monitoring down` removes it with all that it had. If a port is busy, choose another one with `GRAFANA_PORT` or `OTLP_PORT`. This Grafana also has the alerts, but it can't send emails.

#### In Grafana Cloud

The owner does this once. The free plan is enough:

1. Create an account at <https://grafana.com/auth/sign-up/create-user>. It comes with a **stack**, which is your own Grafana, with an address such as `https://yourname.grafana.net`.
2. In <https://grafana.com>, open your stack and choose "Configure" in the box "OpenTelemetry". Create a token there. It shows some variables: copy `OTEL_EXPORTER_OTLP_ENDPOINT` and `OTEL_EXPORTER_OTLP_HEADERS` to the variables of the server on the internet. The others aren't needed.
3. When that server is running, open your own Grafana. In "Administration", "Users and access", "Service accounts", add one with the role "Editor". Then add a token to it.
4. Put both in the file `.env` at the root, which Git ignores:

   ```sh
   GRAFANA_URL=https://yourname.grafana.net
   GRAFANA_TOKEN=glsa_...
   ```

   Then `npm run grafana` sends the charts and the alerts. Run it again when a file of the folder `monitoring` changes. It replaces what is there.
5. In "Alerts & IRM", "Alerting", "Notification configuration", "Contact points", open `grafana-default-email`, write your email and choose "Test". Without this, no alert arrives.

If step 4 comes before the server sends anything, the alert "The server is down" arrives, and it is right.

## Change it

- **Title:** `apps/web/src/app/title.ts` is the only place with the name of the game.
- **Texts:** `apps/web/src/i18n` has one file for each language. The type check fails if a text is missing. The pages about privacy and for parents have theirs in `apps/web/src/app/pages/texts`.
- **Numbers of the rules:** `packages/core/src/game/limits.ts` has all of them, and the texts take them from there. Another number of cards also needs other grids in `apps/web/src/scene`; the type check fails until both agree.
- **Questions between friends:** `packages/core/src/shared/questions.ts` has the ready-made ones, by topic, in the three languages. A new one is one more line, with a code made from the facts of the characters.
- **Nicknames:** `packages/core/src/shared/nicknames.ts` has the list. Many animals are an insult in some country, so ask somebody from there before adding one.
- **Characters:** a character set is an adapter that turns any source into one common format.
  1. Write an adapter that implements `CharacterSetAdapter`. `packages/core/src/characters/testing/inventedAdapter.ts` is a small example.
  2. Give it at least 24 characters.
  3. Use it in `apps/server/src/main.ts` instead of `createAvatarAdapter()`. Also in `apps/web/src/App.tsx`, for the cards that decorate the home screen.

  [`packages/core/src/characters/README.md`](packages/core/src/characters/README.md) explains how to review the characters and what to do when a picture is broken.
- **Rival:** another rival implements `Rival` in `packages/core/src/rival/rival.ts` and also goes in `apps/server/src/main.ts`.

[`docs/architecture.md`](docs/architecture.md) explains how these folders work together. There are three npm packages: `packages/core` has the rules, `apps/web` is the web app and `apps/server` is the server.

| Folder | What it has |
|---|---|
| `packages/core/src/game` | The rules, without any interface |
| `packages/core/src/rival` | The simple rival, which follows a script |
| `packages/core/src/characters` | The common format and the character set |
| `packages/core/src/shared` | What several folders use: the languages, the ready-made questions, the nicknames and how to compare words |
| `apps/web/src/session` | All that the screens know of the server: the requests, the connection and the last game that arrived |
| `apps/web/src/i18n` | The texts in the three languages |
| `apps/web/src/scene` | The 3D board and the flat one |
| `apps/web/src/app` | Screens, chat and dialogs |
| `apps/server/src` | The server. It runs games against the AI or the simple rival, and rooms for two friends. |
| `apps/server/migrations` | The SQL that creates and changes the tables. `npm run tables` writes it. |
| `monitoring` | The charts and the alerts of Grafana |

## Unofficial fan project

The characters come from *Avatar: The Last Airbender*. This project is not affiliated with, endorsed by or sponsored by its owners. Character names and pictures belong to their owners. The picture links come from the third-party [Last Airbender API](https://last-airbender-api.fly.dev/), and your browser loads the pictures from the wiki that hosts them. None of them are covered by this repository's [license](LICENSE).

The title, board and scene were made for this game. The font is [Chakra Petch](https://github.com/m4rc1e/Chakra-Petch), with the SIL Open Font License. The element symbols are by [JorMxDos](https://www.deviantart.com/jormxdos) and are not covered by the license either.
