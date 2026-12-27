# Guess Who Game

A browser version of the classic "Guess Who?" board game with characters from *Avatar: The Last Airbender*, built with React, TypeScript and Vite. The current game is a single board in Spanish: pick your character, start, and flip down the cards you rule out. Questions and answers happen outside the app.

A new version with a rival, chat and three languages is in progress:

- Brief: [`docs/release-1-brief.md`](docs/release-1-brief.md)
- Plan: [`odd/tasks/frontend-release-1.md`](odd/tasks/frontend-release-1.md)

## Run it

You need the current Node.js LTS (or Node.js 24.15 or later in the 24 line).

```sh
npm ci --ignore-scripts
npm run dev
```

Then open the address Vite prints, which ends in `/guess-who-game/`. Characters load from a third-party API, so you need an internet connection.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server |
| `npm run build` | Checks types and builds into `dist` |
| `npm run preview` | Serves the built version locally |
| `npm run lint` | Runs ESLint; warnings fail |
| `npm run typecheck` | Checks types only |
| `npm test` | Runs the tests once |
| `npm run test:watch` | Runs the tests on every change |
| `npm run coverage` | Runs the tests with a coverage report |
| `npm run deploy` | Publishes `dist` to GitHub Pages; build first |

Pull requests and pushes to `main` run lint, type check, tests and build on GitHub Actions.

## Unofficial fan project

This is an unofficial fan project. It is not affiliated with, endorsed by or sponsored by the owners of *Avatar: The Last Airbender*. The character data and pictures come from the third-party [Last Airbender API](https://last-airbender-api.fly.dev/) and belong to their respective owners. They are not covered by this repository's [license](LICENSE).
