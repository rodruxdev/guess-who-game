# Working on this project

For people and agents. [README.md](README.md) has the commands and how to change the game. [docs/architecture.md](docs/architecture.md) explains how the code is built. Here are only the agreements.

## Check a change

1. Always: `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`.
2. If it touches the board, a turn, the connection with the server or a dependency: `npm run test:e2e`.
3. If it touches `apps/server`, `compose.yaml` or a dependency of the server: `npm run test:server`.

The last two need Docker. Each one starts a Redis of its own, and removes it at the end.

## Browser tests

They live in `apps/web/e2e/`. They are few and real: the production build of the page and of the server, a real Redis, the real 3D board, the simple rival and the real character API. They act like a person who reads the screen and uses a mouse, a finger or a keyboard.

- Nothing inside the app is mocked, seeded or reached through test hooks, and the app has no code for these tests.
- Write a component test first. A browser test is only for what that can't show, such as the 3D board, touch or a reload, and only if breaking it would spoil the game. Before adding one, see if an existing one can cover it.
- If the accessibility check fails, fix the app. Don't turn off the rule.
- On your computer, always use `npm run test:e2e`. Never use the CI command, `playwright test` directly or several browsers at once: without limits, they take over the owner's computer.

## GitHub

Checks start only with a label: `run-ci` for lint, types, tests and build, and `run-e2e` for the browser tests. **Only the owner adds them.** Agents never do.

## Agreements

- **Breaking changes are fine.** The game won't be released until the backend is done, so don't write migrations, aliases or code for older versions. This rule ends with the release.
- **Folder borders:** lint enforces them. If it complains, move the code instead of turning off the rule. The [architecture](docs/architecture.md#modules) explains them.
- **Libraries:** only well-known ones, in versions published at least 7 days ago. If you can't confirm that one is safe, don't use it.
- **`player` is always the person looking at the screen**, and `rival` is the other side.
- **Never add drawings of the characters.** Their pictures come only from the links of the API.
