# Backend design

**Status:** agreed on 2026-12-28, and being built in the order of the tasks. When a part is built, its description moves to [architecture.md](architecture.md). This file disappears at the end.

The server runs every game. It keeps both hidden characters, checks every action and sends each person only what they may see. The rules are the ones the frontend already uses.

Already built, and described in [architecture.md](architecture.md#server): complete games against the simple rival, friend rooms with call mode and rematches, the sockets, Redis, guests, and several servers at the same time.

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
| `moderation` | Checks a text before it is delivered |
| `monitoring` | OpenTelemetry setup and the list of numbers we record |

`games` also needs to play with the AI, which is built in `ai`. `data` needs SQLite, and `players` needs the accounts and the limits. As today, each folder receives interfaces (such as `Reports` and `Moderator`), and `main.ts` picks the real pieces.

## Messages that are missing

The [others](architecture.md#messages) are built.

| Message | What is missing |
|---|---|
| `/api/auth/*` | Login, handled by Better Auth |
| `GET /api/me` | The name of the account, and how many AI games are left |
| `POST /api/games` | A game against the AI, with its limits and its budget |
| `report` | Keeping the text of the report. In an AI game, reporting one answer. |
| `rivalChoice` | After the AI fails: continue with the simple rival, or try again |

## Offensive messages

Only in friend games with chat. OpenAI's moderation is free and checks each text, before the server loads the room.

1. A flagged message isn't delivered yet. The person who wrote it sees a warning and can edit it or send it anyway.
2. If they send it, the friend receives it with an alert: it may be offensive, and they can leave and report.
3. "Leave and report" ends the game without a winner and saves the report.

The server marks the message itself. A browser that skips the warning can't remove the alert. If OpenAI doesn't answer in time, the message is delivered without a mark.

There is no mute and nobody is banned.

## Data

Redis only has [what is happening now](architecture.md#what-redis-has), and that is built. If a new version of the server can't read a game against the AI, it must not count as a daily game.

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
| AI | A fake OpenAI for failures and odd replies. The real one only in the evals. |
