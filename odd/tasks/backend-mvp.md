# Backend of the MVP

Objective: the server that runs every game: AI, friend rooms, accounts, monitoring. Backend only. Design: `docs/backend-design.md`. Scope and rules: `docs/release-1-brief.md`.
Delivery: independent pull requests into `main`, step by step. The owner merges, and adds the CI labels. A step starts when the previous one is merged.
Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. If the web app's board, turns, saved game or dependencies change, also `npm run test:e2e`.

## Specs

Text in quotes is the owner's. The rest is what the owner chose in the interview of 2026-12-28.

### Base

- S1. TypeScript on Node with Fastify and Socket.IO. The server uses the rules of `packages/core`, never a copy.
- S2. One repository with separate packages: web, server and shared rules. The web app keeps working as it does today.
- S3. "I also want to use docker or something like that to run the game locally, we can add a step to set that up."
- S4. "let's focus on the backend things and after everything is done, let's leave a list of things missing in the frontend and the complete integration with the backend. Don't integrate things with frontend either."
- S5. Every game runs on the server. A person never receives the other side's character before the end, in any message, error or log.
- S6. "I think we can use redis to save the game state or in progress and for the accounts, daly limits and others I think we can use SQLlite". SQLite is hosted once online, and a file on a computer.
- S7. "do safer rollouts of updates": a game in progress survives an update of the server.
- S8. Hosting is open: "I'll decide later, I'm not sure where I'll put it yet". The server is a normal container and depends on no provider.

### Games

- S9. "I would like to have one user as the admin of the game and that user can start the game only when both users selected their players without any countdown."
- S10. If the admin leaves before the start, the friend becomes the admin after 2 minutes.
- S11. "I also wanted to add a way to hide the chat and the turns, so players can play by call and without a chat. Consider this for the backend for now, frontend will change later." It is chosen only when creating the room.
- S12. In call mode, a wrong guess tells both players and does nothing else.
- S13. In a friend game, a player can give up at any moment, after a confirmation. It is a loss at once.
- S14. Players can type an optional nickname. Without one they are "Guest", or the name of the account.
- S15. A name is recognized also when it is short and follows a title ("Yue", "Zei", "Wu", "Yu"). "combustion" alone doesn't name Combustion Man, because it is also an ability.

### AI

- S16. "I wantad to try if AI could answer the questions of users just mentioning what's the serie in the system prompt and build from there. We will need to create some eval to check how we'll it does and there we can start getting the facts of characters or start thinking in RAG or others". "I think you can use the data from the wiki and work with that."
- S17. The simple rival stays on the server as a backup and has no limit of games, also for guests.
- S18. If the AI stops in the middle of a game, after some automatic retries the player chooses: continue with the simple rival, or save the game and try later within 24 hours. That game doesn't use a daily game.
- S19. The AI budget starts at $5 per month, with a daily limit for the whole app.

### People and data

- S20. "the user that sends the message should see a warning and have the chance to edit it or send it. If it's sent, the user that receives the message sees an alert that we think that may be an offensive message and mention that if they want they can leave and report." OpenAI's moderation decides what is flagged.
- S21. "we need a button for users to actually leave the game because the rival was not playing correctly and at that moment I would like some kind of report for us, but I don't think we can enforce a lot of things." No mute and no bans.
- S22. "I don't want to save raw messages". Only reported text is saved, encrypted, for 30 days. In AI games, a player can report one answer. Everything else keeps numbers only.
- S23. Kept: win and loss totals per account, reports for 30 days, and one line per finished game without chat. In AI games that line also has the numbers of the AI (L11).
- S24. "Log in can come last". Google, GitHub and email link. Guests get 1 AI game, and accounts 3 per day.
- S25. "I would love some monitoring and setting up a monitoring tool for everything." "I would like to spent few or almost nothing around monitoring, but it's fine if for now it's on cloud. I don't want to deal with self hosting that". Grafana Cloud's free plan, with alerts by email.

### Way of working

- S26. "We cand do independent PRs step by step, keep coordination with me and let me know if I need to merge something or if you want me to test before merging. Also, follow ODD recommendations if for one task you need to create different PRs, that's fine, too"
- S27. The agreements of `CLAUDE.md`: no code for older versions, only well-known libraries published at least 7 days ago, folder borders, and only the owner adds CI labels.
- S28. The owner's computer stays usable: containers have limits, and only one broad test run or browser at a time.

### Assumptions, to confirm in the review

- A1. "Leave and report" ends the game without a winner.
- A2. A rematch starts when both ask for it. Both choose again, the admin starts, and the mode stays the same.
- A3. A room closes 30 minutes after the last person leaves it, or 30 minutes after a game ends without a rematch.
- A4. A flagged nickname is rejected, and the person types another one.
- A5. A text with a link is rejected, as the brief says. A person can send at most 10 messages in 10 seconds.
- A6. A secret character can't be changed once chosen, as in today's rules.
- A7. Drizzle reads and writes SQLite, because Better Auth supports it.
- A8. A small terminal client, `npm run play`, lets the owner try AI games and friend rooms before the screens exist. It is a development tool.

## Tasks

Tasks of the same step touch different folders and run at the same time, except in step 1.

### Step 1: base

- [x] T1 | S2, S27 | worker | Move the code into `packages/core` and `apps/web`, with the same behavior, commands, borders and CI | PR 25
- [x] T2 | S1, S5, S9-S14, S18, S20, S21 | worker | `packages/core/src/protocol`: schemas of every message, and one list of error codes | PR 26
- [x] T3 | S1, S3, S8, S28 | worker | `apps/server` with `/health`, its build and image, and `compose.yaml` with web, server and Redis | PR 27

### Step 2: core

- [x] T4 | S5, S9, S11-S13, S15, S21 | worker | Rules in `packages/core`: admin start, call mode, giving up, ending by report, sides for the second person, names | PR 28
- [x] T5 | S1, S5-S7, S17 | worker | `games`, `sockets`, `data` (Redis): a complete game against the simple rival, deadlines, reconnection, two servers sharing one Redis | PR 30
- [x] T5b | A8 | worker | `npm run play`: a terminal client to try the games | PR 34
- [x] T6 | S5, S16, S22 | worker | `ai`: `OpenAiRival`, its prompts, and the `npm run evals` command with a spending limit | PR 29
- [x] T7 | S16 | inline | About 150 eval questions in the three languages, taken from the wiki, for the owner to review | PR 29

### Step 3: friends and quality

- [x] T8 | S9-S14 | worker | `rooms`: codes, joining, admin, nicknames, start, disconnection, rematch, closing | PR 32
- [x] T9 | S6, S21-S23 | worker | `data` (SQLite): reports with encryption and deletion, and finished games | PR 33
- [x] T10 | S20, S22 | worker | OpenAI's check of messages and nicknames, the warning, the mark, links and sending limits | PR 35
- [x] T11 | S22, S25 | worker | `monitoring`: numbers, traces, logs, dashboards and alerts as files, and the leak test | PR 37
- [x] T12 | S17-S19, S23 | worker | AI in the server's games: retries, the player's choice, the daily AI budget, and the AI numbers of each finished game | PR 36
- [ ] T13 | S16 | with the owner | Run the evals, compare the steps of information, and choose the version and the target

### Step 4: accounts

- [x] T14 | S6, S14, S23, S24 | worker | `players`: Better Auth, guests who sign in later, totals | PR 38
- [x] T15 | S17, S19, S24 | worker | Limits for guests, accounts and the whole app | PR 39

### Step 5: close

- [x] T16 | S4 | inline | `docs/frontend-integration.md`: the missing screens and texts, and every step to connect the web app | PR 40
- [x] T17 | S1-S28 | inline | Move the design into `docs/architecture.md`, update README and `CLAUDE.md`, play the final result | PR 40, and the fixes in the others

### Step 6: online

- [ ] T18 | S7, S8, S25 | with the owner | Hosting, automatic deployment, domain and secrets | blocked: waits for the owner to choose the hosting
- [ ] T19 | S5, S20-S24 | independent verification | Security check before the launch, including a bot check for guests | after T18

### What the owner provides

| When | What |
|---|---|
| Before T13 | An OpenAI key of its own project, with a hard monthly limit. The review of the questions of T7. |
| Before T11 closes | A free Grafana Cloud account |
| Before T14 closes | Login apps of Google and GitHub, and an account to send emails |
| Step 6 | The hosting, a hosted SQLite and Redis, and the subdomain |

## Log

- L1 (2026-12-28). User request: "I wanto start working in the backend services for this game. There are a lot of things that we need to do to complete the MVP. Check the documentation we have so far and I want you to start with an interview to me to understand how I want to shape the backend, the main decisions about technologies, architecture, patterns and others that we may need to do for the backend considering that the UI is almost ready and just waiting the backend to adjust some things."
- L2. Goals of the project, chosen by the user: real-time multiplayer, AI engineering, classic backend design, and cloud and operations. Hosting can cost about $5 to $10 per month.
- L3. On the plan: "I want to plan right now the implementation of everything. Log in can come last, but I want to have AI and Friend rooms working for the MVP and I think we can try to define and shape everythig right now so you can use a lot of agents to implement."
- L4. On saved games: "I don't want to save a lot of data about the games". Then: "I want to think as we are going online after some changes, so I want to build this correctly." So Redis is there from the start.
- L5. On AI conversations: "I don't want to save raw messages, probably we would need to encrypt the messages just in case or if we save them not encrypted we may want to warn users about it?" The user then chose: only what a player reports, encrypted.
- L6. On characters: "There are a lot of characters". So the owner reviews the eval questions, not the 900 facts of the 75 characters.
- L7. On the screens of friend rooms: "I'll do them when you are finish with another agent."
- L8. Prices and limits checked on 2026-12-28 on the pages of each vendor. Railway: about $5 per month with Postgres, hard spending limit. Fly.io: $7.69 plus traffic. Hetzner 1 GB: 6.59 euros with backups; its cheapest plans weren't available. Turso free: 5 GB, 10 million writes per month. Upstash Redis free: 250 MB, 500,000 commands per month. Grafana Cloud free: 14 days, 50 GB of logs, 3 users. On Railway and Fly.io a disk belongs to one running copy, so SQLite as a file means an outage in each update.
- L9. GPT-6 Luna: $0.10 per million input tokens, $0.01 cached, $0.50 output, with structured outputs. The moderation endpoint is free. A project can have a hard monthly limit. With the brief's 8,000 input and 500 output tokens per call, 150 questions cost about $0.16.
- L10. From the exploration of the code: the core folders use no browser API, but plain Node can't load them without a build, because of imports without extension. The state is plain JSON, about 3.7 KB at the start. The sides aren't turned around for a second person yet. Friend rooms and login have no screens.
- L11 (2026-12-28). User: "Do you think that the rematch socket message should be instead a different endpoint or the same endpoint to start a game? And should we save the AI stats in the SQLlite db or just in Grafana?" Agreed ("Yeah, that makes sense"): a rematch with a friend is a socket message, and one against the AI uses `POST /api/games`. The totals of each AI game go in SQLite, and the detail of each call only in Grafana.
- L12 (2026-12-28). The user merged the plan (pull request 24) without comments, so A1 to A8 stand. "As I didn't worked with sockets before there are some things I might miss, so feel free to explain me things here or ask me if I get things correctly."
- L13. T1 route: worker, because of the context backstop. The core is shared as TypeScript source, without a build of its own: Vite, Vitest and the future build of the server read it directly. Its tests run in Node instead of a simulated browser, which proves that a server can use it.
- L14 (2026-12-28). Before T1 changed anything, `npm test` passed in 6 of 7 full runs (697 tests in 41 files). The one failure was in `oneTab.test.tsx`, "blocks the second tab and leaves the first one alone": it looks for the focus before the page sets it. T1 stays a pure move, and this test gets its own fix afterwards.
- L15 (2026-12-28). T1 evidence: the same 697 tests pass, and the 331 of the core run in Node. Lint, typecheck, build and the 3 browser tests pass. The built site has the same 13 files, and only its CSS lost two classes that no screen uses. The lock file has the same 352 packages and versions. 41 forbidden imports fail in lint and 15 allowed ones pass. Not run: `deploy`, `test:e2e:ci` and the GitHub workflows, where only the path of the report changed. For T3: Node can't run the source of the core directly, because its imports have no extension, so the server needs a build.
- L16 (2026-12-28). The user merged T1 (pull request 25) without adding the CI labels, so GitHub hasn't run the checks on the new structure yet. New instruction: "You can fix things. I want you to start doing all the work until you finish a task. You divided the tasks earlier. I don't want to be that much in the loop". So each task is finished, checked and reviewed before the user hears about it. They only decide on merges and real product questions.
- L17. The unstable test: reproduced in 2 of 80 tries. The focus always arrived, just after the test looked for it. The test now waits for it, and so does the one for "You win".
- L18 (2026-12-28). Changes to the plan of T2 and T3, decided by the agent. The interfaces between folders of the server leave T2: each one is written when its step starts, next to the code that uses it. Tests that need Redis have their own command, so `npm test` still works without Docker. T2 and T3 run at the same time, each in its own worktree and with its own pull request. Only the branch of T2 changes this document.
- L19 (2026-12-28). T2 evidence: 87 tests of the messages, 784 in total, and lint, typecheck and build pass. The worker broke 11 rules one at a time, and a test or the type check caught each one. Decided afterwards by the agent: `game` and `room` have the server's time, because a browser can have a wrong clock; `closed` tells why a connection ended; there is no "your friend is typing", because nobody asked for it. T4 has to update `protocol/view.ts` when it adds reasons to end or fields to the view; the type check fails until it does.
- L20 (2026-12-28). T3 evidence, from the worker: 28 unit tests and 5 with a real Redis; everything starts with `docker compose up`, and the server is healthy 0.8 seconds after its container starts and stops in 0.6. Idle, the three containers use 56 MB. New packages: fastify 5.12.10, redis 5.12.5 and @types/node 24.19.5. Problems found and fixed: a request that kept the server open for 10 seconds, a Redis that disappeared without closing its connection, and logs of Fastify that included addresses. On the owner's computer Docker runs without root and can't limit the processor, only the memory. For T5: by default Fastify sends the text of an error in its 500 answers, so the error format has to hide it (S5).
- L21 (2026-12-28). The independent check of T3 found five problems in the first version: stopping took 10 seconds and failed with an unused connection or a paused Redis, Ctrl+C could interrupt the cleanup of the tests, some wrong variables crashed with a stack trace, the text of an error could reach the logs, and a Redis that never answered the first message was never tried again. They went back to the worker, with a test for each one. For T5: today the 404 and 400 answers repeat the address, and the 500 ones the text of the error.
- L22 (2026-12-28). T3 fixed and reviewed: 739 tests, and 9 with a real Redis. The review approved it. For T5: log again when the reason of a Redis failure changes, because today only the first one is logged; and close Socket.IO before the app, because closing cuts those connections at once. For T18: a check that builds the images.
- L23 (2026-12-29). The user asked if the Docker images were safe, and then for a wider check. The nginx image came from an address without maintenance and had known problems: changed. The server moved from `node:24-slim` (111 known problems in its system packages) to Google's distroless image (21, none with a fix), and the containers lost the permissions they don't need. In GitHub, the user chose to turn on the alerts about libraries and to protect `main`, and not the block of secrets or the weekly updates. For T18 and T19: a password for Redis, rebuilding the images regularly, and repeating the check. Pull requests 26 and 27 are merged, without the CI labels.
- L24 (2026-12-29). Decisions of step 2, by the agent. The browser talks to the server through the same address as the web app, so there is no CORS; T16 and T18 set it up. Only WebSocket, without the older transport, so a connection never depends on which server answers. Servers tell each other about changes through Redis, without another library. The server writes its own version of what `apps/web/src/session` does, because that folder disappears with the integration. Giving up in a friend game is the existing `surrender`, allowed at any time. Only the branch of T4 changes this document.
- L25 (2026-12-29). T4 evidence: 898 tests, lint, typecheck, build and the 3 browser tests pass. 2,000 random AI games (256,562 actions) and 200 whole sessions of the web app gave the same result as `main`. Decided: before the start nobody can claim the win, because there is nothing to win; "sang" doesn't name Chit Sang, because it is an everyday word; "Jet", "Song" and "June" still name their characters, so "jet black hair" asks to confirm a guess. For T8: check the admin before `start`, and refuse it while someone is away; limit how often a person guesses in call mode; turn the chat around with `otherSide`. For T16: after a report, the ending screen would say "It's a draw" above the reason.
- L26 (2026-12-29). The owner's computer stopped at 18:43 with two agents and a server test running. The cause isn't proven. The work that wasn't in Git was rebuilt from the saved sessions of the agents. User: "remember that I don't have a lot of RAM and I'm using the PC, too so limit the tests and usage of heavy processes like PW or others". Since then: one heavy command at a time with at most 3 GB, whole suites once at the end, images once for each step, and no browser tests without asking.
- L27 (2026-12-29). T6 and T7 evidence: 945 tests, lint, typecheck and build pass. An independent check captured 15,141 requests of 400 games and found no leak. It found that the spending limit counted a call of unknown cost as free: fixed, now it counts the most it can cost. Nothing has used the real OpenAI yet. For T12: take `mostUsd` when `costUsd` is null, and `beforeCall` can stop a request. Before T13, from the review: save the results while the evals run, stop at once with a wrong key or without money, and don't count failures of OpenAI as wrong answers. Names in other forms ("Dama Pintada", spaces between letters, other alphabets) aren't recognized yet: T19.
- L28 (2026-12-29). User: "as we don't have this in production I thinkw e can skip the games simulation or tests locally, just when everything is ready you can test things". So tests are still written with each task, but they don't run on the owner's computer until the backend is complete. Until then, each task only runs lint and typecheck there. What nobody has run yet is listed in the pull request and tested in T17. The label `run-ci` runs the tests on GitHub instead, and only the owner adds it.
- L29 (2026-12-29). T5 evidence: 1,103 tests pass together with pull requests 28 and 29, `test:server` passed twice (37 tests), and a game against the real image worked, also after losing the connection. Then an independent check, only by reading, found that half an emoji in a message would freeze a game for 24 hours. Fixed by keeping the version outside the JSON, with a test. **That fix and its test haven't run yet.**
- L30 (2026-12-29). Left by that check. For T8: the rule of one connection can fail while Redis comes back, and a person whose game was lost with Redis isn't told. For T10: limit the messages that wait in a connection, the new games of a person and of a network, and how long an ended game stays, because about 3,000 new games fill Redis. To test in T17, in this order: the half emoji; SIGKILL and the end of a lease, with the final history; three quick connections on two servers, also while Redis returns; a flood of messages and of new games, with the memory; the traffic and the `trace` logs, searched for hidden data; and breaking the rules of the version, the lease, applying a turn once, ownership and the hidden character, to see a test fail.
- L31 (2026-12-29). The review approved the two commits of T5 that have the code. For T8, before the saved format changes: a server must not delete a game that it can't read, because during an update the old server would delete the games of the new one (S7); also log when Redis refuses the subscription, and add the id of the game to the failures of the rival. For T17: `redis.test.ts` may fail from time to time, because it waits for the reason of one connection and there are two.
- L32 (2026-12-29). T8. The first agent tried to design all of it in one reply, went over the limit of the system and wrote nothing. So the parent made the design, and four agents built it in small parts. Decided: a room and its game are one saved value; everything that depends on time goes through one function, `settle`; a person enters the new place first and leaves the former one later, so a wrong code changes nothing. The points of L30 and L31 for T8 are done, except the limit of guesses in call mode, which goes to T10.
- L33 (2026-12-29). T8 evidence: lint and typecheck pass, and the parent read all the code of the server. **None of its tests have run**, and it also changed how the games against the simple rival are saved. To run in T17, in this order: `npm test`, `npm run build`, and `npm run test:server` first with `store`, then `rooms`, then `games`, and then all of it.
- L34 (2026-12-29). Left by T8. For T10: limit how many wrong room codes a person and a network can try, because the code is all that protects the free place of a room. For T16: when a friend leaves a game that has ended, their name disappears from the final screen. For T18: a server without players sends about 8,900 commands to Redis per hour, 6.4 million per month, and the free plan of L8 allows 500,000. So Redis must be one without a price for each command, or the servers must look at the pending work less often. While two versions run at once, the older one also takes the work of games that it can't read, and holds it for some seconds.
- L35 (2026-12-29). T9. Decided: a finished game and a report are first saved in Redis, in the same step that ends the game, and then a server takes them to SQLite. So a database that is down never stops a game, and nothing is lost unless Redis is lost too. In a friend game, a report keeps the nickname of the reported person and at most the last 100 texts that they wrote, and nothing of who reports. `DATABASE_URL` and `REPORTS_KEY` have no default, so a server on the internet can't start with a key that everybody knows. The owner reads the reports with `npm run reports`.
- L36 (2026-12-29). T9 evidence: lint and typecheck pass, the parent read all the code, and the review approved it. **None of its tests have run.** It changes the scripts that save every game and every room, so in T17 `store` goes first. Then: the image and its volume (its owner, and libSQL inside the image), and `docker compose down` and `up` to see that the data stays. Lint now needs about 2 GB of memory, probably because of the types of Drizzle.
- L37 (2026-12-29). T10. Decided: OpenAI checks each text before the room is loaded, for 2 seconds at most, and without an answer the text is delivered without a mark. The server decides the mark, so no browser can avoid it. Limits: 10 texts in 10 seconds, 3 guesses in 30 seconds in call mode, 200 messages in 10 seconds and 50 waiting for each connection, and in 10 minutes 30 new games or joins for a person (120 for a network), of which 20 joins (60 for a network). A game is deleted 1 hour after its end. An address is only kept as a hash with a key, for 10 minutes.
- L38 (2026-12-29). T10 evidence: lint and typecheck pass, and the parent read all the code. **None of its tests have run.** For T13: with the real key, try one rude text, a normal one and a nickname. For T18: `PROXIES` must be the real number of proxies in front, and somebody has to check it online: with a wrong one, everybody shares the limits, or anybody avoids them. For T16: the screens of the warning and of the alert, and the new error `too_many_requests`.
- L39 (2026-12-29, night). User: "I'm going to review this tomorrow in the morning, keep working and if it's possible for you to finish everything, when everything is done make some game tests by your own with friend matches with two browsers if it's possible. I'll add the openAI key tomorrow. It's fine if you start stacking the PRs and make certain order to merge. Also, if everything is ready I will want you to create a claude artifact to explain me all the architecture and changes you did of all the PRs I didn't review, yet." So the local tests run once everything is written (T17), with two real browsers for the friend games, and at the end there is a page that explains the architecture and each pull request.
- L40 (2026-12-29, night). T12. Decided: the AI has three tries for each turn, and then the person chooses. The simple rival goes on with the same character and cards, and never lowers a card because of a question that it doesn't understand. `AI_DAILY_USD` is 0.16: from there no new game has the AI, and from twice that no game calls it. Each call is charged when it ends, also when its game has moved on. A report of one answer has the question, the answer and the AI's character, encrypted.
- L41 (2026-12-29, night). T12 evidence: lint and typecheck pass, and the parent read all the code of the server and the core. **None of its tests have run.** The web app uses the changed simple rival, so its browser tests go in T17 too. For T13: one real game with a small `AI_DAILY_USD`.
- L42 (2026-12-29, night). T11. Decided: `main.ts` wraps the pieces from outside, so almost no folder knows that it is measured. A number only has labels from short lists of ours, about 600 series for each server, and a request, a message or a call to the rival is a trace. Without `OTEL_EXPORTER_OTLP_ENDPOINT` nothing is measured. The charts and the alerts are files, and `npm run grafana` sends them. If Grafana doesn't answer, the standard output says it once and the games go on.
- L43 (2026-12-29, night). T11 evidence: lint and typecheck pass, and the parent read all the code. **None of its tests have run.** For T17: the local Grafana (2 GB of memory) with the charts, a trace and a log. For the owner: an account of Grafana Cloud, with the steps of the README, and check there that the id of the numbers is `grafanacloud-prom`. For T19: a flood of requests could use the 50 GB of traces of the free plan.
- L44 (2026-12-30, night). T16. The guide has the steps, the screens and the text of every error. Writing it showed what the screens would lack, so the server now also says if the AI can't play until tomorrow, if a game has answers of the AI, and when a room closes. A friend can be reported after the end of the game too, or giving up would avoid the report. Left as they are: nobody is told about a loss after 24 hours, and the final history doesn't have the ids of the messages.
- L45 (2026-12-30, night). T14. Decided: the id of a person with an account starts with `account:`, and the one of a guest is a hash, so neither can be made from the other. If SQLite can't say whose session it is, the answer is an error, and never a guest. When a guest signs in, their unfinished game or their room goes to the account in one step, unless the account already has one. Google and GitHub must say that the email is verified. Pictures, tokens, addresses and browsers aren't saved. Each way to sign in only exists with its variables.
- L46 (2026-12-30, night). T14 evidence: lint and typecheck pass, and the parent read the code of the accounts, the hand-over, the totals and the configuration. **None of its tests have run.** For the owner: the apps of Google and GitHub, and an email service, with the steps of the README. For T19: a copied cookie can work for 5 minutes after signing out, and whoever opens the link of another person enters that account.
- L47 (2026-12-30, night). T14's review approved `96182c4` with 7 warnings, and all are fixed: the server refuses the key for development with a `PUBLIC_URL` on the internet; the totals are deleted before the account, and each hour the ones without an account; only an answer that can carry the new cookie renews a session; `GET /api/me` tries the hand-over again; and the log says why Better Auth refused a request. Lint and typecheck pass. The review saw neither these fixes nor the merge with T11, and **no test has run**.
- L48 (2026-12-30, night). T15. Decided: a guest has 1 AI game, the guests of a network 5 each day together, and an account 3 each day, by the day in UTC. A new game counts in all its counters or in none, in one script of Redis. The game keeps the names of its counters, and the save that says that the AI stopped removes them, so only one server gives the game back. The hash of a network now stays for up to 2 days, and also in the game of the guest, instead of only the 10 minutes of L37.
- L49 (2026-12-30, night). T15 evidence: lint and typecheck pass, and the parent read the code. **None of its tests have run.** Known limits: a guest who keeps playing gets one more AI game after 30 days; if a server dies between saving that the AI stopped and giving the game back, it stays counted; a game that a new version can't read stays counted too.
- L50 (2026-12-30, night). T16 joined with T14 and T15, and its parts about accounts were checked against the code. The web app must use plain requests for the accounts: the server refuses `get-session`, which the client of Better Auth needs. A new guest can also have 0 AI games, because of the limit of their network, so the text for guests asks them to sign in. `GAME_FORMAT` is 5. Lint and typecheck pass, and **none of its tests have run**.
- L51 (2026-12-29, night). T17 evidence, on a copy with every pull request together: 1,614 unit tests, 84 with built servers and a real Redis, the 3 browser tests of the web app, lint, typecheck and build pass. In one real browser, two people with their own sessions and servers played in 13 steps: chat, a reload, a server that stops, a link, a guess, a report, a rematch, call mode and a second tab. It was a small test page, because the web app doesn't use the server yet. The Docker image started, two people played in it with `npm run play`, it stopped with code 0, and its data was there after `docker compose down` and `up`. `npm run reports` showed the report.
- L52 (2026-12-29, night). What the first run found. In the code: a wrong `PUBLIC_URL` gave an unclear error (38), and the server refused headers for a Grafana on the same computer (37). In the tests: two stopped a server before it had called the AI (36), and five didn't know `isResting` (40). **Not tried:** the real OpenAI, Google, GitHub and email, a real Grafana, and Redis away for more than 45 seconds with friends playing.
