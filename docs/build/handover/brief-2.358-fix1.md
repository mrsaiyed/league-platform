# Brief: step 2.358, round 2 (builder, Opus)

Read `/home/user/league-platform/.local/briefs/builder-common.md` and follow it. Folder `/home/user/league-platform/.local/lanes/2.358-suggest-divisions`, branch `lane/2.358-suggest-divisions`. Start every command with `. /home/user/league-platform/.local/env.sh &&`. Round 1 built the commands and the screen: read `docs/build/handover/lanes/2.358.md` ("Left for the next helper" is your list) and the step's line `**2.358 ` in `docs/build/STAGE-2.md`. Do not merge anything in; the lead does.

THE LEAD'S DECISION (S-442, Decided for you; write its pending file `docs/specs/v1/decisions-pending/S-442.md` in the same form as the others, and the spec line it touches): the made-up association demo (the seed of step 2.361; find it with grep for its schools) also gets a DRAFT NEXT SEASON with the same schools, districts and gyms and NO games, so redrawing districts before a season can be tried and walked. The played season stays as it is. Reason: it is what an admin does in the off-season, it touches only made-up data, and it is removed by deleting the seed lines.

Then, in order (stop at 100 commands, commit what passes, update the note):

1. The seed's draft season, with the seed's own test.
2. The browser test at 390 on that draft season: every sentence of the Done test (suggest 4, Move and back seeing both groups' trips change, Use these districts → 13 moved and about 40, nothing changes before the press, a game added after the suggestion → whole save refused and suggested again, "Has games: stays" shown on the played season, Pin + Suggest again keeps it). Find things by the data marks the note lists. Pictures at 390 and 1280 in `test-results/` (`divisions-proposal-390.png`); the groups must be cards like `docs/design/mocks/pictures/divisions-proposal-390.png`. Break one thing by hand under the test and see it fail.
3. `npm run build:web` then `node scripts/page-size-budget.mjs`; `npm run test:web`.

Before your last commit: `npm test` WHOLE, vitest of `apps/web` whole and `packages/database/src/stores` whole (with isolation coverage; it is slow: run it in the background with output to a file and read the tail), `packages/core` teams and leagues, `npm run check`, `npm run typecheck`, prettier on every file you commit, `node scripts/secret-scan.mjs`. Do not edit DECISIONS.md. NEVER `npx playwright install`.
Your numbers: T-1141 to T-1144, S-442 (the decision above), S-443 to S-445. Push with `node scripts/push-lane.mjs`. Report in at most 16 lines.
