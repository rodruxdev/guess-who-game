# Frontend for release 1

Playable frontend with a scripted rival, built from `docs/release-1-brief.md` and a design mockup (removed in PR 12, see L17).
No backend, login or real AI. Delivery: stacked pull requests, never merged or deployed by the agent.

## Specs

- S1. "Implement everything, steps 1, 2 and 3 and create as many PR as you may need."
- S2. "try to use the most known libraries. If you can't confirm that a library is safe to use, don't use it."
- S3. "it's fine if you do all the frontend changes you can with a script or something mocking the behaviors." The backend is planned later with the user.
- S4. "For the images, use the logic I have in the code to use the images from the API, avoid using the other characters." No drawn characters: a card whose picture fails shows the name.
- S5. "For the login, we'll probably use a suplier, but you can skip the implementation of that."
- S6. Game rules are those in `docs/release-1-brief.md`, sections "How a game works", "Modes" and "Defaults".
- S7. Each game draws 24 random characters from a reviewed pool of about 60 to 80. Both sides get the same 24, in different positions.
- S8. Phones and small tablets: "I want it to be full screen the board and have a button to open the chat and all that interaction and a button to close it." "The chat should also cover the complete screen when it's open".
- S9. The rival's secret character is never exposed to the UI before the game ends. The rival's board exposes positions only.
- S10. UI in Spanish, Portuguese and English.
- S11. The app uses its own title, kept in one constant ("Whox that?", see L16), and original scene art and symbols.
- S12. "If there is a blocker on your side that may need my decision you can leave it for me later".

## Tasks

- [x] T1 | S1 | inline | Brief, chosen design and this plan | commit: 515736a, PR 1
- [x] T2 | S2 | delegated | Update tooling and dependencies, test setup, CI checks | commit: f03acdd, PR 2
- [x] T3 | S6, S9 | delegated | Pure TypeScript game rules with tests | commit: 3e8944c, PR 3
- [x] T4 | S4, S7 | delegated | Character set format, Avatar adapter, reviewed pool | commit: 4a5413e, PR 4
- [x] T5 | S3, S9 | delegated | Scripted rival behind a replaceable interface | commit: 966fb4c, PR 5
- [x] T6 | S5, S8, S10, S11 | delegated | Home, choose, game, chat and ending screens | commit: d7a7084, PR 7
- [x] T7 | S4, S8, S11 | delegated | 3D scene, card pictures, non-WebGL fallback | commit: 6edae5a, PR 6
- [x] T8 | S1-S11 | delegated | Browser checks at all sizes, accessibility, start-up time | commit: 3578647, PR 8
- [x] T9 | S4, S11 | mixed | Characters and pictures from the first screen, approved scene, Yugoda removed | commit: aac1c28, 96cdcb4, PR 9

## Log

- L1. User request: "I thin this is fine so far. There are some interaction we need to fix in the final code, but let's use this design so far. I'm going to sleep and I'll leave the PC for you. Implement everything, steps 1, 2 and 3 and create as many PR as you may need. I think you have almost all for this. For the implementation, try to use the most known libraries. If you can't confirm that a library is safe to use, don't use it. If you are going to create something in the backend I'd like you to use TS in the backend and take care of the libraries. For the login, we'll probably use a suplier, but you can skip the implementation of that. Try to do it all, if there is a blocker on your side that may need my decision you can leave it for me later and try to get as close as you can to the final result. For the images, use the logic I have in the code to use the images from the API, avoid using the other characters."
- L2. Scope answer: "I think it's better if we plan the backend better, so it's fine if you do all the frontend changes you can with a script or something mocking the behaviors."
- L3. Reviews: if a native review needs the user's click, skip it and mark it on the pull request. Later: "it's fine if you use RDD and review things" and "Try to advance as much as you can without my permissions".
- L4. Decision: designs 01 to 03 and the earlier copy of 04 contain drawn lookalikes of the show's characters, so they stay out of the repository.
- L5. Browser checks run one at a time under CPU and memory limits (see Engram `config/pc-resource-limits`).
- L6. T2 evidence: independent check in a clean clone passed (install, lint, typecheck, 5 of 5 tests, build, audit with 0 vulnerabilities) and GitHub CI passed. The native high-risk review was skipped as agreed in L3. For T8: JavaScript grew from 59 to 92 kB gzipped; consider adding `engines` to package.json.
- L7. T3 and T4 evidence: lint, typecheck, build and 114 of 114 tests pass, including 300 random full games with a leak search. The live API returned a picture link for all 76 pool characters. Owner review of every pool entry is pending. For T5: the answering side needs an action to ask for a clearer question.
- L8. T7 scene must be original: own setting, symbols, shapes and colors. No places, props, emblems or drawn characters from any series. Character pictures come only from the API links.
- L9. T5 evidence: 316 tests outside the scene pass, lint and typecheck pass; the rival won 103 of 200 simulated games. Delivery order: board scene (T7) as PR 6, screens (T6) as PR 7, final checks (T8) as PR 8.
- L10. T7 evidence: 68 scene tests and lint pass; viewed at six sizes; 4 of 4 live pictures loaded on the cards. The turn marker was changed from blue to ochre because the user asked for no blue border. Not measured: speed on a real graphics card or phone.
- L11. T6 evidence: lint, typecheck, build and 430 of 430 tests pass; home, choose, game, guess and ending screens viewed on desktop and phone with the real scene and live pictures. For T8: README is outdated, Yugoda's link returns a gray placeholder, some card names are small, lowered back-row cards are partly hidden, start-up time.
- L12. T8 evidence: lint, typecheck, build and 526 of 526 tests pass. Full games played in a test browser at three sizes and in three languages. First 3D frame 2.85 to 2.16 s with software rendering. Waiting for the owner: review of the character pool, a test on a real phone, the final title, and the backend plan.
- L13. User feedback after trying the game: "I want them to load when it renders, so the board nevers is seen empty. Remove Yugoda from the game." and "the 3D design is different from the design we made." The user also asked for the official element symbols; the project's own symbols are used instead. Evidence: 562 tests, lint, typecheck and build pass; the scene was compared with the design at computer and phone sizes.
- L14. PR 10: guessing after an answer and ending the turn at any step, as the user asked. PR 11: the element symbols can be replaced with local files, which git and builds leave out; the home page credits their author (JorMxDos on DeviantArt) while they are in use. No reuse license was found, so publishing the files waits for the artist's permission.
- L15. User: "Add the symbols to the PRs, I got the confirmation." The four pictures by JorMxDos are now in the repository and in builds, with the credit on the home page. Name asked for: "something like 'Avatar guess whox?'". Set to "Whox?", without the two existing brand names. The user will review the character facts and try a real phone together with the backend.
- L16. User: "let's use "whox that?"". The title is now "Whox that?".
- L17. User: "delete all that and the mockup as we have the final designs ready and working locally." PR 12 removes the 04 mockup and its own copy of three.js. Both stay in the git history from PR 1.
- L18. User: "For the CI I want it to be triggered only if I add a label to the PR." The `run-ci` label starts it, and pushes and merges don't. Changed in PR 12 only, so that every branch still contains the one below it, as GitHub stacks require. The native review approved it with two non-blocking notes: a skipped check counts as passed if it is ever made required, and `main` is no longer tested after merges.
- L19. User: merges everything as a GitHub stack, and nothing is released until the backend is ready. `docs/architecture.md` explains the structure and patterns and lists improvements, as the user asked. The README credit of the symbols was corrected.
