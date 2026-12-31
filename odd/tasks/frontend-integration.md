# Connect the web app with the server

Objective: the screens use the server for every game: the simple rival, the AI and friends. Guide, until W21 deleted it: `docs/frontend-integration.md`, steps 1 to 7. Design rules: `design/system.md`, "Light theme (04)".
Delivery: stacked pull requests on top of #41. The owner merges, and adds the CI labels.
Checks: the ones of `CLAUDE.md`. One heavy command and one browser at a time.

## Specs

Text in quotes is the owner's, from 2026-12-30.

- F1. "Try to integrate everything that won't need something from me."
- F2. "I'm not sure yet what type of login I'll use, I'll investigate a bit more." So step 8 stays out: no screen, text or request to sign in. The button "Sign in" keeps saying that accounts aren't ready.
- F3. The guide decides what each screen shows, its texts and its errors. This document only adds what the guide leaves open.
- F4. The browser never knows the character of the rival before the end, never applies the rules, and never uses its own clock for a deadline.
- F5. `app` only talks to `session`. Only `session` knows HTTP and Socket.IO.
- F6. Nothing that the person wrote is lost: a draft is deleted only after the server accepts it.
- F7. The three languages, the keyboard, a screen reader, phones and reduced motion work as well as today.
- F8. The game that is published in GitHub Pages stays as it is until there is hosting. Nobody runs `npm run deploy`.
- F9. The owner's answers to the decisions of the agent. About a card that moves when the server answers: "I'd like optimistic updates and undo on errors". So F4 has one exception: the page may show at once a card that the person moves. The server still decides.
- F10. About the person who is reported: "I think we should show that the other user leave the game because they reported the user and that we are sorry."
- F11. About an unfinished game against a rival, which counted as a loss: "Let's make it a draw." Giving up is still a loss, and between friends who leaves still loses.
- F12. About warnings in the log when the money of the AI ends: "Let's add the logs with the other changes I'm requesting for now."
- F13. The owner agreed with the other six decisions: 5 AI games each day for the guests of a network, a text without a check if OpenAI is slow, the AI in the main button, the words, a rude nickname is refused, and the 5 minutes after signing out. The email and the name of an account wait for the login.
- F14. About a chat where children and adults could talk: "we can use A for now". Between two people there is no free text: ready-made questions, the answers Yes, No and I don't know, and nicknames from a list. Call mode stays: "the idea is that the communication between users is off the game". Free text between people isn't planned, so its code goes away: the warning, the alert and the check of links.
- F15. Against the AI and the simple rival, the text stays open. Before the first game with the AI, a dialog says that it is from OpenAI, not to write personal data, and to ask the parents under 18. A filter stops emails and phone numbers before OpenAI, and each request has a code of the person that means nothing outside the game. Nobody asks for an email.
- F16. "let's take the risk and continue with this. I'll be monitoring anyway and if the numbers of users start growing we'll need to think in the parent consent and somehow to detect children."
- F17. "As we are removing the actual chat, you can later do a PR to remove all the logic related to report". That is, between friends. About the report of a wrong answer of the AI: "Keep that other type of report."
- F18 (2026-12-30, night). About the login: "let's just start with the magic link". Google stays in the server, turned off, and its button only appears if the server has it. The owner has a domain.
- F19. The database never has the email of anybody, only a code made from it. It replaces the encryption of F13. The owner knows the price: we can't write to the players.
- F20. "I don't want to save google permissions": neither the tokens nor the list of what the person allowed. From the name, only the first one.
- F21. "My objective is to finish all the code work and then just open the services and keys that this needs to work publicly." So everything that needs no account of the owner is built and tested now.
- F22. About the hosting: "I'll research a bit more about the hosting [...] get everything ready so tomorrow I can get the env values and test everythign locally and then think about the hosting." So nothing here depends on one company.

## Decisions

- D1. Without the login, a guest without AI games reads: "You have no more games against the AI for now. The simple rival has no limit."
- D2. On the home screen, the main button is "Play against the AI" while the person has AI games left. If not, it is "Play against the simple rival".
- D3. The dialog about what happens with what you write comes with the AI, because from there OpenAI receives texts. With friends it gets its second part.
- D4. The AI is tried with the fake OpenAI of the server tests. The real one waits for the owner's key.

## Tasks

Each one is a branch on top of the previous one.

- [x] W1 | F5 | inline | Step 1: one address for the page and the server, in Vite, nginx and Docker | PR 42
- [x] W2 | F4-F6 | worker | Step 2: `session/requests.ts` and `session/connection.ts`, with their tests. Nothing changes on the screens. | PR 42
- [x] W3 | F3-F7 | worker | Step 3: today's game against the simple rival, run by the server. The connection messages. The browser tests with the server and Redis. | PR 43
- [x] W4 | F3, D1-D4 | worker | Step 4: choose the rival, the AI has stopped, no AI today, report an answer | PR 44
- [x] W5 | F3-F7 | worker | Step 5: create, join, wait, choose and start, the friend is away, give up, rematch. One browser test with two people. | PR 45
- [x] W6 | F3, F4 | worker | Step 6: timer and call mode | PR 46
- [x] W7 | F3, D3 | worker | Step 7: the warning, the alert, leaving with a report | PR 47
- [x] W8 | F1-F8 | inline | Every test, friend games on the real screens, `docs/architecture.md`, and the guide without what is built | PR 48
- [x] W9 | F10-F12 | worker | The warnings about the money of the AI, an unfinished game is a draw, and what the reported person reads | PR 49
- [x] W10 | F9 | worker | A card moves at once, and goes back if the server refuses it | PR 50
- [x] W11 | F14 | worker | The rules, the messages and the server learn the ready-made questions, next to the free text | PR 51
- [x] W12 | F14 | worker | The screens of a friend game use them, and the nicknames come from a list | PR 52
- [x] W13 | F14 | worker | The free text between people goes away, with its check, its warning and its alert | PR 53
- [x] W14 | F17 | worker | The reports between friends go away | PR 54
- [x] W15 | F15 | worker | The dialog, the filter and the code before the AI | PR 55
- [x] W16 | F19, F20 | worker | The server saves a code in the place of the email, only the first name, and nothing about permissions | PR 56
- [x] W17 | F18 | worker | The screens: sign in with a link, the account with its totals, sign out and delete | PR 57
- [x] W18 | F21 | worker | The pages about privacy and for parents, as drafts for a lawyer | PR 58
- [x] W19 | F21 | worker | Ready for the internet: the fonts without Google, nothing in an account that nobody uses, the safest cookies and the headers | PR 59
- [x] W22 | F21, F22 | worker | Few Redis commands without players, so a free plan is possible, and a server that fits in little memory | PR 60
- [x] W21 | F21, F22 | parent | A guide to test everything on the owner's computer: `docs/try-it.md` | PR 61
- [ ] W20 | F21 | with the owner | The deployment to the hosting that they choose | after W19

## Log

- FL1 (2026-12-30). The owner asked for the integration without the login. The backend (28 to 41) is still in review, so these pull requests start from 41.
- FL2 (2026-12-30). W1 evidence: through nginx in Docker and through Vite, the page, a new game, the cookie and the socket work, and a page of another site is refused. W2 evidence: lint, typecheck and 435 tests of the web app pass, and each of 41 rules that were broken on purpose made a test fail.
- FL3 (2026-12-30). W3 evidence: lint, typecheck, build, 1,777 unit tests, 89 with real servers and the 3 browser tests pass. In a real browser, a server stopped in the middle of a game and the game went on. Decided: a card moves when the server answers; the cards of the home screen fall and change at the start; without the answer of `GET /api/me` nobody can start a game, or another one could be lost without a warning. The test of the level of the simple rival moved to the core.
- FL4 (2026-12-30). W3's review approved its code and found two old errors that stayed on the screen; both are fixed in PR 43. W4 evidence: lint, typecheck, 468 tests of the web app and the 3 browser tests pass; each of 34 rules that were broken on purpose made a test fail. In a real browser with a fake OpenAI: a whole game won, three failures and the simple rival until the end, reports during the game and afterwards. Decided: with no AI games left the button stays and its dialog says why. Not tried: the real AI, and a screen reader.
- FL5 (2026-12-30). W5 evidence: lint, typecheck, 564 tests of the web app and 4 browser tests pass, one of them with two people in a whole game; 37 of 39 rules broken on purpose made a test fail, one was not needed and is gone, and the other one got its test. The screens were seen on a desktop and a phone, with a name of 20 wide letters. Decided: create and join are dialogs, so a link opened during a game loses nothing; the final screen stays until the person goes on; the part about friends of the dialog of what you write came here and not in W7.
- FL6 (2026-12-30). W6 evidence: lint, typecheck, 597 tests of the web app and the 4 browser tests pass; 26 rules were broken on purpose, and one test got stricter. In a real browser: a call game with wrong guesses and the limit of guesses, and a missed turn with a timer of 1 minute, with one computer an hour late. Decided: call mode is a screen of its own; on a phone its guesses have a fixed place under the board. Not tried in a browser: claiming the win after two missed turns.
- FL7 (2026-12-30). W7 evidence: lint, typecheck, 656 tests of the web app and the 4 browser tests pass; about 70 rules were broken on purpose, and one test got stricter. In a real browser, with a fake OpenAI, in three languages and three sizes: the warning, the alert, leave and report, a report after the end, and claiming the win after two missed turns. `npm run reports` showed both reports. Decided: if leaving fails after the report, the person goes home anyway. If the friend has already left the room, the report has no nickname, but it keeps their messages. Not tried with the real OpenAI.
- FL8 (2026-12-30). W8 evidence: the 21 open branches (28 to 48) join from GitHub without conflicts, with 31 right after 39 or at the end. On the joined code, types, lint, 2,048 tests, 89 with real servers, the 4 browser tests and the Docker image pass. With `docker compose`, two friends played a whole game through nginx. An agent that didn't write the code played everything in a real browser, and found one medium and seven low problems. PR 48 fixes them. Not tried: the real OpenAI, `run-e2e` on GitHub, a real screen reader, and friends who play while Redis is away for more than 45 seconds.
- FL9 (2026-12-30). W9 evidence: lint, typecheck, 2,044 unit tests, 90 with real servers and the 4 browser tests pass; 17 rules broken on purpose made a test fail. Decided: the message `leave` still gives up; a report after the end stays silent; the server says which side reported. The laws were read on official pages: the ECA Digital of Brazil (Lei 15.211/2025, art. 21) limits messages between users by default, and the contract of OpenAI (3.3) asks for the consent of the parents. A lawyer has to confirm it before going online.
- FL10 (2026-12-30). W10 evidence: lint, typecheck, 708 tests of the web app and the 4 browser tests pass; 18 rules were broken on purpose, and one test got stricter. In a real browser with 2 seconds of delay, a card fell at once, and a refused one went back with its text. Decided: only the cards move at once; when the turn ends, a card on its way stays as the person wants it, because the rules let them move cards in any turn.
- FL11 (2026-12-30). W11 evidence: lint, typecheck, 2,106 unit tests, 90 with real servers and the 4 browser tests pass; 10 rules broken on purpose made a test fail. Decided: 113 questions in 7 topics; after Yes or No the asker lowers cards at once; after "I don't know" the asker keeps the turn, as before; a question that is rude, that almost names a character or that nobody fits is left out. The parent corrected six texts in English afterwards, and ran the unit tests, lint and typecheck again.
- FL12 (2026-12-30). W12 evidence: lint, typecheck, 2,097 unit tests, 90 with real servers and the 4 browser tests pass; 26 rules broken on purpose made a test fail. A whole game in a real browser, in Spanish and Portuguese, at four sizes, without accessibility problems. Decided: one click asks; the questions already asked show their answer; the list stays where the person left it; 24 nicknames, all animals. The owner still has to read the nicknames and the questions.
- FL13 (2026-12-30). W13 evidence: lint, typecheck, 2,046 unit tests, 90 with real servers and the 4 browser tests pass. A test sends to a friend room every action with a text and ten other tricks, at each step and on a call: all are refused, nothing is saved and the friend receives nothing. Decided: a finished game with a friend has no language (migration 0003); the limit of 10 in 10 seconds is only for the texts to a rival. The owner merged 28 and 29. GitHub showed a conflict in 30 that Git doesn't have, because it shared two bases with `main`: `main` was joined into it, and no other one has two bases.
- FL14 (2026-12-30). W14 evidence: lint, typecheck, 1,980 unit tests, 89 with real servers and the 4 browser tests pass. A friend room refuses `report` and saves nothing. The report of an answer of the AI works as before, and one from the chat of a real browser appeared in `npm run reports`. The table of the reports didn't change.
- FL15 (2026-12-30). W15 evidence: lint, typecheck, 2,056 unit tests, 89 with real servers and the 4 browser tests pass. In a real browser with a fake OpenAI, the refused texts never reached it. The leak test looks for the code of a person in the logs, Grafana, SQLite and the messages to the browser. Decided: "Continue game" doesn't show the dialog, because that person read it before the game; the filter also refuses `@` names. Before going online: zero data retention in OpenAI, and a lawyer.
- FL16 (2026-12-30). Joined check of 30 to 55. Pull request 31 had conflicts with 55 in the evals and in `ai/openAi.ts`, so it now starts from 55 and is the last one to merge. On the joined code: lint, typecheck, 2,087 unit tests, 89 with real servers and the 4 browser tests pass. The Docker image also passes, with two people in `npm run play`: a text that one of them wrote didn't reach the other one or the logs. Two friends played a whole game with `docker compose`.
- FL17 (2026-12-30). W16 evidence: lint, typecheck, 2,112 unit tests and 90 with real servers pass. An experiment with Better Auth showed first that a code can replace the email in the two ways. A code needs `REPORTS_KEY`: without it, a link starts a new account.
- FL18 (2026-12-31). W17 evidence: lint, typecheck, 2,190 unit tests, 90 with real servers and 5 browser tests pass, and the link works with the real nginx image. Decided: the tab that the link opens takes the game by itself, and `compose.yaml` sends the links to the port of the web app. `docs/frontend-integration.md` only has the manual checks now: W21 moves them and deletes it.
- FL19 (2026-12-31). W18 evidence: lint, typecheck, 2,221 unit tests and 5 browser tests pass, and the pages work with the real nginx image. Each fact of the pages was compared with the code. Found: Google Fonts receives the address of everybody, the log of nginx had addresses and links, and nobody reads the language of an account. The second one is fixed here, and the others in W19.
- FL20 (2026-12-31). W19 evidence: lint, typecheck, 2,314 unit tests, 92 with real servers and 5 browser tests pass, and every screen works with the real images and the new policy. Found: `rediss://` didn't send the name of the server, and Grafana had no limit. For T19, when the game is online: the https cookies in a browser, Firefox and Safari, and an encrypted Redis.
- FL21 (2026-12-31). W22 evidence: lint, typecheck, 2,323 unit tests, 94 with real servers and 5 browser tests pass. Measured with a real Redis: 190,000 commands in 30 days without players (6,960,000 before), 200 for a game against the simple rival and 400 with a friend. Memory: 256 MB is right. Accepted: a connection that dies without closing is noticed in up to 40 seconds.
- FL22 (2026-12-31). W21: `docs/try-it.md` has the keys, the variables, what to do if something fails and the manual checks. There is no example file of the variables, because a safety rule of the agent refuses files with that name: the guide has the text.
