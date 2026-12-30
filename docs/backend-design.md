# Backend design

**Status:** agreed on 2026-12-28, and being built in the order of the tasks. When a part is built, its description moves to [architecture.md](architecture.md). This file disappears at the end.

The server runs every game. It keeps both hidden characters, checks every action and sends each person only what they may see. The rules are the ones the frontend already uses.

Already built, and described in [architecture.md](architecture.md#server): complete games against the AI and the simple rival, the budget of the AI, friend rooms with call mode and rematches, the sockets, Redis, guests, accounts and their totals, several servers at the same time, finished games and reports in SQLite, the check of offensive messages and links, and the limits.

The [brief](release-1-brief.md) says what the game does. The [task document](../odd/tasks/backend-mvp.md) says who builds each part and in what order.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Permanent data | SQLite, hosted once online | Free at this size. The server keeps nothing on its own disk, so an update has no outage. |
| AI | OpenAI, behind the `Rival` interface | Changing the model touches one folder. |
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
| `monitoring` | OpenTelemetry setup and the list of numbers we record |

`players` needs the AI games of each day, with their table in `data`. As today, each folder receives interfaces (such as `Archive`), and `main.ts` picks the real pieces.

## Messages that are missing

The [others](architecture.md#messages) are built.

| Message | What is missing |
|---|---|
| `GET /api/me` | How many AI games are left |
| `POST /api/games` | The AI games of each person and day |

## Offensive messages

The server [does its part](architecture.md#offensive-messages-and-links). These screens are missing:

1. The person who wrote a message that may be offensive sees a warning, and can edit it or send it anyway.
2. If they send it, the friend sees an alert with it: it may be offensive, and they can leave and report.

## Data

Redis only has [what is happening now](architecture.md#what-redis-has), and that is built. If a new version of the server can't read a game against the AI, it must not count as a daily game.

### SQLite: only what must last

Finished games, reports, [accounts](architecture.md#what-an-account-keeps) and their totals [are built](architecture.md#what-lasts). This is missing:

| Table | What it has | Kept |
|---|---|---|
| Daily use | AI games per person and day | 30 days |

Players must be told that we can read what is reported.

## Signing in

The server [does its part](architecture.md#signing-in). These parts of the web app are missing:

1. The screen with the ways to sign in that `GET /api/me` gives, and the text for an `?error=` in the address.
2. The button to sign out, and the one to delete the account.
3. A new connection after signing in or out, because each connection keeps its person.

## AI

The rival, its evals and its games are built. architecture.md explains [the rival](architecture.md#ai-rival), [the games](architecture.md#games-against-the-ai) and [the money](architecture.md#the-money-of-the-ai).

### How it improves

Start with the least information and add more only if the evals ask for it.

| Step | What the AI receives | |
|---|---|---|
| 1 | The name of the character and of the series | Built: `--level names` |
| 2 | Also our 12 facts for each character | Built: `--level facts` |
| 3 | Also the picture, or more text from the wiki | Only if needed |
| 4 | RAG, only if that text becomes too long to send | Only if needed |

The first run of the evals is the baseline. The owner then decides which result is good enough.

### What is missing when the AI fails

- A game where the AI stopped doesn't use a daily game of the person.
- The screen to choose between the simple rival and trying again.
- When the budget of the day is spent, the screen of a new game offers the simple rival.

## Monitoring

| Area | Numbers |
|---|---|
| Server | Requests, errors, response time, memory, open connections |
| Games | Started, finished and left, by mode; time per action; conflicts while saving |
| AI | Calls, failures, time, tokens, cost of the day, blocked answers |
| Services | Response time and errors of Redis, SQLite and OpenAI |

Grafana keeps 14 days and shows how things work now. SQLite has what we compare months later, such as two versions of the prompt.

Alerts go by email: the server is down, errors rise, the AI fails, or the daily AI budget is almost gone.

Logs, traces and numbers never have messages, nicknames, room codes, cookies, emails or characters. A test plays a game with known words and searches for them in everything the server sends.

## Run it on a computer

The [README](../README.md#everything-with-docker) explains it. Still missing: a screen that uses the server, and a local Grafana, optional and off by default.

