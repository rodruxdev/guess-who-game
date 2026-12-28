# Ready for the backend

Improvements from `docs/architecture.md` that prepare the frontend for a server, friend rooms and a real AI.
Delivery: pull requests stacked on 13. Never merged or deployed by the agent. No change in how the game looks or plays, except where a spec says so.

## Specs

- S1. "I want you to do 1, 3, 4 and 5. 2 is fine. The person that sees the screen is the player." So `player` always means the person looking at the screen, in every version of the session.
- S2. "But besides that I do want to do from 6 to 12 from the list of improvements in @docs/architecture.md and I also want the small changes that are named there."
- S3. Item 1, as corrected by the user in L12: only one tab of the browser plays at a time. "If the game is open in another tab, do like Whatsapp that blocks both tabs and ask you to use just one tab in the browser for that page as you are playing." No backend work: "I want to discuss it first."
- S4. Item 3: "One zod schema for actions, with length limits, used by both sides."
- S5. Item 4: "Stop waiting after some seconds and show the retry button that already exists."
- S6. Item 5: "Report a safe error code, and add an error screen for the whole app." A report never holds the rival's character or raw error text.
- S7. Item 6: "Move the card drawing and the rival's turn into their own files."
- S8. Item 7: "Extract the focus logic into a hook, and the step buttons and dialogs into components."
- S9. Item 8: "Move `Language` to a shared file and `namesFor` to `characters`."
- S10. Item 9: "Export the limits from `game` and use them everywhere."
- S11. Item 10: "Use `fetch` inside the adapter and delete the three" (`services/getCharacters.ts`, `constants.ts` and axios).
- S12. Item 11: "One browser test that plays a full turn on the real board."
- S13. Item 12: "Add an automatic accessibility check to that browser test."
- S14. Small changes: enforce the borders with `no-restricted-imports`; group `src/scene` in `engine`, `paint`, `flat` and `symbols`; give `Board` and `Stage` in `app` and `scene` different names; rename the storage keys and `package.json`, which still say "guess-who-game".
- S15. From the first project: "try to use the most known libraries. If you can't confirm that a library is safe to use, don't use it." Only `@playwright/test` and `@axe-core/playwright` are added, both for tests.
- S16. CI runs only with a label that the user adds, never the agent. "CI for playwright should be separate": its own workflow with its own label, `run-e2e`. The `run-ci` checks never start a browser.
- S17. "to run it locally make a special command to not use a lot of the PC in the process": the local command is the limited one by default, with one browser at a time.
- S18. "Try to do real e2e tests for playwright and do few tests." The tests use the production build, the real 3D board and the real rival, and act like a person. Nothing inside the app is replaced.
- S19. "Save this instructions in claude.md when you work on it." S16 to S18 and S20 go in `CLAUDE.md`, in the pull request of T4.
- S20. "this game is not released anywhere so we can brake things and keep doing braking changes safely. We are just going to release after the backend is done." No migrations, aliases or compatibility code.
- S21. "When you are done, clean the architecture file to just save the actual structure and not improvements." At the end, `docs/architecture.md` has no improvements, sizes, suggested order or future folders. Its text and diagrams describe only what exists.

## Tasks

- [x] T1 | S4, S5, S6 | delegated | Check actions, limit the wait for the rival, report errors, app error screen | PR 14
- [x] T2 | S14 | delegated | Group `src/scene` and rename the repeated names | PR 15
- [x] T3 | S9, S10, S11, S14 | delegated | Shared code in its place, no leftovers, new keys, borders enforced | PR 16
- [x] T4 | S12, S13, S15-S20 | delegated | Few real browser tests with an accessibility check, their own CI, the light command, `CLAUDE.md` | PR 17
- [x] T5 | S7, S8 | delegated | Split `gameSession.ts` and `GameScreen.tsx` | PR 18
- [x] T6 | S1, S3 | inline | Only one tab plays at a time | PR 19
- [x] T7 | S1-S21 | inline | Update `docs/architecture.md`, leave only the actual structure in it at the end, play the final result, close | with each PR

## Log

- L1. User request: "I ran the command. and I want you to do 1, 3, 4 and 5. 2 is fine. The person that sees the screen is the player. But besides that I do want to do from 6 to 12 from the list of improvements in @docs/architecture.md and I also want the small changes that are named there."
- L2. Order: T1 and T2 touch different files and run at the same time. T4 comes before T5 and T6 so that the bigger changes have a browser test behind them.
- L3. The deploy path (`base` in `vite.config.ts`, `homepage` in `package.json`) keeps "guess-who-game", because it is the address of the repository. It changes with the hosting.
- L4. The computer has to stay responsive: browsers run one at a time, on four slow cores and with a memory limit.
- L5. User: "Some considerations I want you to have are: - CI for playwright should be separate and to run it locally make a special command to not use a lot of the PC in the process. Try to do real e2e tests for playwright and do few tests. Save this instructions in claude.md when you work on it. - For now, this game is not released anywhere so we can brake things and keep doing braking changes safely. We are just going to release after the backend is done."
- L6. T1 evidence: 651 of 651 tests, lint and typecheck pass; 60 games and 30,000 actions gave the same results as before the change. Known: an error boundary can't catch errors in event handlers or while files load.
- L7. T2 evidence: only names, paths and imports changed; 651 of 651 tests, lint, typecheck and build pass; three.js stays in one file that loads after the first screen; home and game were viewed with the 3D board.
- L8. User: "When you are done, clean the architecture file to just save the actual structure and not improvements." The list stays in the git history from PR 13.
- L9. T3 evidence: 674 of 674 tests, lint, typecheck and build pass. 70 snippets proved the borders, and `i18n` got its own afterwards. A series' everyday words stay in `characters/avatar/commonWords.ts`, but the general `namesFor` imports them, so a second series needs a small change there.
- L10. T4 evidence: 3 browser tests passed 5 times in a row and once more in the parent's own run (1.2 minutes, 811 MB, about 2.6 cores, every browser process inside the limits); 674 of 674 component tests, lint, typecheck and build pass. Failures of the picture service and Google Fonts don't fail the tests. The `run-e2e` workflow hasn't run yet: it waits for the user's label.
- L11. T5 evidence: 684 of 684 tests, lint, typecheck and the 3 browser tests pass. The session gave the same snapshots, saves and reports in 500 random games; acting between microtasks, 2 seeds differed by one report each. The game screen gave the same HTML and focus in 10,118 states. Known: an error report can be skipped if the game is closed at the same instant; "End turn" on small screens is kept between steps, so its color may fade briefly.
- L12. User: "stop the agent, I think you are wrong with 19. [...] I wanted just that the same play to be shown in different tabs of the browser, so user can just play one game at the time." Then: "I think that we can do something simpler for tabs. If the game is open in another tab, do like Whatsapp that blocks both tabs and ask you to use just one tab in the browser for that page as you are playing." and "Yes, I didn't want to do backend work yet. I want to discuss it first." The unfinished remote session was deleted and never pushed.
- L13. T6 and T7 evidence: 693 of 693 tests, lint and typecheck pass; the 3 browser tests pass, and the phone one uses two real tabs. `docs/architecture.md` describes only what exists. The earlier list of improvements is in the git history from PR 13.
