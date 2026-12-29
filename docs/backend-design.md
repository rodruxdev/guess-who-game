# Backend design

**Status:** agreed on 2026-12-28, and being built in the order of the tasks. When a part is built, its description moves to [architecture.md](architecture.md). This file disappears at the end.

The server runs every game. It keeps both hidden characters, checks every action and sends each person only what they may see. The rules are the ones the frontend already uses.

Already built, and described in [architecture.md](architecture.md#server): complete games against the simple rival, the sockets, Redis, guests, and several servers at the same time.

The [brief](release-1-brief.md) says what the game does. The [task document](../odd/tasks/backend-mvp.md) says who builds each part and in what order.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Permanent data | SQLite, hosted once online | Free at this size. The server keeps nothing on its own disk, so an update has no outage. |
| AI | OpenAI, behind the `Rival` interface | Changing the model touches one folder. |
| Login | Better Auth, last | Google, GitHub, email link, and guests who sign in later. |
| Monitoring | Grafana Cloud, free plan | Nothing to host. The server uses OpenTelemetry, so the tool can change. |
| Hosting | Not chosen | The server is a normal container, so Railway, Fly.io or an own server all work. |

## Packages

One repository with npm workspaces.

```mermaid
graph TD
  web["apps/web<br/>screens, 3D board, texts"]
  server["apps/server<br/>HTTP, sockets, AI, data"]
  core["packages/core<br/>rules, characters, rival, protocol"]
  web --> core
  server --> core
```

| Package | What it has |
|---|---|
| `packages/core` | `game`, `characters`, `rival` and `shared`, plus `protocol`: every message between browser and server, as zod schemas |
| `apps/web` | Today's `app`, `scene`, `i18n` and `session`. It keeps working without a server until the integration. |
| `apps/server` | Everything below |

`web` and `server` never import each other. Lint enforces it, along with the borders that exist today.

### Folders of the server that are missing

| Folder | Its job |
|---|---|
| `rooms` | Friend rooms: codes, admin, start, rematch |
| `ai` | `OpenAiRival`, its prompts and the evals |
| `moderation` | Checks a text before it is delivered |
| `monitoring` | OpenTelemetry setup and the list of numbers we record |

`games` also needs the deadlines of friend games, `data` needs SQLite, and `players` needs the accounts and the limits. As today, each folder receives interfaces (`RoomStore`, `Reports`, `Moderator`), and `main.ts` picks the real pieces.

## What happens when you ask a friend a question

```mermaid
sequenceDiagram
  actor You
  participant Server as server (games)
  participant Check as moderation
  participant Rules as core (rules)
  participant Redis
  actor Friend

  You->>Server: act(ask, "Do they have a beard?")
  Server->>Check: is this text fine?
  Check-->>Server: yes
  Server->>Redis: load the game
  Server->>Rules: applyPlayerAction
  Rules-->>Server: new state, or a rejection with a reason
  Server->>Redis: save, only if nobody changed it meanwhile
  Server-->>You: accepted, and your view
  Server-->>Friend: their own view
```

A game against the simple rival already works like this, without the moderation and the second person.

## Sides

Inside the state, the admin or the only person is always `player`, and the friend or the AI is `rival`. Before sending anything, the server turns the sides around for the second person. So in every browser, `player` is still the person looking at the screen.

`game` exports `turnViewAround` and `turnSummaryAround` for this. `otherSide` is for everything else that has a side, such as the chat and the admin.

## Messages

This is the overview. What isn't for a game against the simple rival doesn't work yet. The exact data of each message is in [`packages/core/src/protocol`](../packages/core/src/protocol/index.ts): `http.ts` for the requests, `sockets.ts` for the socket messages and `errors.ts` for the errors.

| HTTP request | What it does |
|---|---|
| `GET /health` | Tells the hosting that the server and its data work |
| `GET /api/me` | Who you are, your limits, and the game or room you can return to |
| `POST /api/games` | Starts a game against the AI or the simple rival. Also a rematch: with the id of the previous game, the first turn alternates. |
| `POST /api/rooms` | Creates a room: chat language, timer, call mode, nickname |
| `POST /api/rooms/:code/join` | Joins a room with a nickname |
| `/api/auth/*` | Login, handled by Better Auth |

| Socket message | Direction | What it does |
|---|---|---|
| `watch` | to the server | Enters your game or room, and receives everything again after a reconnection |
| `act` | to the server | One player action, such as a question or a lowered card |
| `start` | to the server | The admin starts the game |
| `leave` | to the server | Gives up. When nobody is playing, leaves the room. |
| `report` | to the server | Leaves and reports in a friend game. Reports one answer in an AI game. |
| `rematch` | to the server | Asks your friend for another game. When both ask, the room goes back to choosing. |
| `rivalChoice` | to the server | After the AI fails: continue with the simple rival, or try again |
| `game` | to the browser | Your complete view, the chat, the deadline and the state of the rival |
| `room` | to the browser | Who is here, who has chosen, who the admin is |
| `closed` | to the browser | The room closed, or you opened the game in another place |

The server replies to each socket message: it went well, or the code of an error.

`game` and `room` include the time of the server. The browser uses it for countdowns, because its own clock can be wrong.

The connection stays open between games: after `POST /api/games`, the browser sends `watch` with the new game.

A rematch with a friend is a socket message because the friend has to see it and agree. Against the AI nobody has to agree, so it is a new game, with the same checks of limits and budget.

## Rooms

```mermaid
stateDiagram-v2
  [*] --> waiting: the admin creates the room
  waiting --> choosing: a friend joins
  choosing --> waiting: someone leaves
  choosing --> playing: both chose and the admin starts
  playing --> ended: win, draw, someone leaves, or a report
  ended --> choosing: both want a rematch
  ended --> [*]: the room closes
```

- Choosing has no timer and no countdown. Only the admin can start, and only when both have chosen.
- If the admin is gone for 2 minutes before the start, the friend becomes the admin.
- **Call mode** is chosen when creating the room. It has no chat, no turns and no timer. Both can move their cards and guess at any time. A wrong guess is shown to both and has no other effect.
- In a friend game you can give up at any time. It counts as a loss.
- The rules don't know who the admin is. The server checks it, and then sends them the action `start`. For a report, it sends `report`. The rules refuse both if a person sends them as a move.

## Offensive messages

Only in friend games with chat. OpenAI's moderation is free and checks each text.

1. A flagged message isn't delivered yet. The person who wrote it sees a warning and can edit it or send it anyway.
2. If they send it, the friend receives it with an alert: it may be offensive, and they can leave and report.
3. "Leave and report" ends the game without a winner and saves the report.

The server marks the message itself. A browser that skips the warning can't remove the alert. If OpenAI doesn't answer in time, the message is delivered without a mark.

There is no mute and nobody is banned.

## Data

### Redis: only what is happening now

Games against a rival are there already. Still missing:

| What | Deleted |
|---|---|
| A game with a friend | When the room closes |
| A room: code, people, settings | When it closes |
| The next deadline of each friend game, in the list of pending work | When it is applied |

If a new version of the server can't read a saved game, that game ends without a winner. It must not use a daily game.

### SQLite: only what must last

| Table | What it has | Kept |
|---|---|---|
| Accounts and sessions | What Better Auth needs, the name and the language | Until the account is deleted |
| Totals | Wins, losses and draws per account | With the account |
| Daily use | AI games per person and day, and AI cost per day | 30 days |
| Finished games | Date, mode, result, turns and language. AI games also have the model, the version of the prompt, the calls, tokens, failures and cost, and whether the simple rival took over. No names, chat or characters. | No limit |
| Reports | The reported text, encrypted, with the reason and the date | 30 days |

The key that encrypts the reports is a secret of the server and never goes in the database. Encryption protects the text if someone steals the database. We can still read it, and players are told so.

On a computer, SQLite is a file. Until the release, a change in the tables just creates the file again.

## AI

The rival and its evals are built, and [architecture.md](architecture.md#ai-rival) explains them. The server doesn't use them yet.

### How it improves

Start with the least information and add more only if the evals ask for it.

| Step | What the AI receives | |
|---|---|---|
| 1 | The name of the character and of the series | Built: `--level names` |
| 2 | Also our 12 facts for each character | Built: `--level facts` |
| 3 | Also the picture, or more text from the wiki | Only if needed |
| 4 | RAG, only if that text becomes too long to send | Only if needed |

The first run of the evals is the baseline. The owner then decides which result is good enough.

### When the AI fails

The server retries twice by itself. Then the player chooses to continue with the simple rival, or to come back within 24 hours. That game doesn't use a daily game. When the daily AI budget runs out, new games offer the simple rival.

## Monitoring

| Area | Numbers |
|---|---|
| Server | Requests, errors, response time, memory, open connections |
| Games | Started, finished and left, by mode; time per action; conflicts while saving |
| AI | Calls, failures, time, tokens, cost of the day, blocked answers |
| Services | Response time and errors of Redis, SQLite and OpenAI |

Grafana keeps 14 days and shows how things work now. SQLite has what the server needs to decide, such as the AI cost of the day, and what we compare months later, such as two versions of the prompt.

Alerts go by email: the server is down, errors rise, the AI fails, or the daily AI budget is almost gone.

Logs, traces and numbers never have messages, nicknames, room codes, cookies, emails or characters. A test plays a game with known words and searches for them in everything the server sends.

## Run it on a computer

The [README](../README.md#everything-with-docker) explains it. Still missing: a screen that uses the server, and a local Grafana, optional and off by default.

## Tests

| What | How |
|---|---|
| Rooms | Unit tests, without network or data. Then two people against the real server, as in the [tests that exist](architecture.md#tests). |
| AI | A fake OpenAI for failures and odd replies. The real one only in the evals. |
| Leaks | Everything a friend receives is searched for the other person's character, as the tests of the simple rival already do |
