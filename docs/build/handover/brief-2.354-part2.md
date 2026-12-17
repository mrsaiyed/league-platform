# Brief: step 2.354, part 2 (builder, Opus)

Read `/home/user/league-platform/.local/briefs/builder-common.md` and follow it. Folder `/home/user/league-platform/.local/lanes/2.354-part2`, branch `lane/2.354-part2` (branched from part 1's lane `lane/2.354-where-schools` at e21217a, which lands on the build branch while you work: do not merge anything in; the lead does). Start every command with `. /home/user/league-platform/.local/env.sh &&`.

Your step is the line `**2.354 ` in `docs/build/STAGE-2.md`. Part 1's note is `docs/build/handover/lanes/2.354.md`: read "What exists" and "Left for the next helper". The look is `docs/design/divisions-by-place.md` section 1 (picture `team-place-390.png`; your screens are drawn as cards like it, not bare lists) and the window's points above section X (S-414: a rough time beside every mile figure).

Build what part 1 left, and only that:

1. The team page's "Where the team is (staff only)": home gym, a ZIP or town, or no place yet; once found, "Found", the nearest and farthest teams with rough time. Use part 1's commands (`teams.set_team_club`, the school place save) — no new data. KEEP THE TEAM PAGE UNDER ITS 200 KB (it is 199.4): server-render it or put it in its own small component loaded only on that page; run `npm run build:web` then `node scripts/page-size-budget.mjs`.
2. The venue form's ZIP field.
3. A browser test at 390 for both (find rows by their data mark, never a bare `href*=`), pictures at 390 in `test-results/`; a scorekeeper and a visitor see none of it; scripts off: the form works. Add the new fields to the harmful-text walk.

Before your last commit: `npm test` WHOLE, vitest of `apps/web` whole, `packages/core` and `packages/database/src/stores` where you touched them, `npm run check`, `npm run typecheck`, prettier on every file you commit, `node scripts/secret-scan.mjs`. Do not edit DECISIONS.md; new read fields go in `role-matrix-fields.test-helper.ts`. NEVER `npx playwright install`.
Your numbers: T-1126 to T-1129, S-434. Append your part to the lane note `docs/build/handover/lanes/2.354.md` under "## Part 4" (keep it within 35 more lines). Commit and push with `node scripts/push-lane.mjs` from your folder. Report in at most 16 lines.
