# Brief: step 2.354, part 2

Read `/home/user/league-platform/.local/briefs/builder-common.md` and follow it. Folder `/home/user/league-platform/.local/lanes/2.354-where-schools`, branch `lane/2.354-where-schools`. Part 1's note is `docs/build/handover/lanes/2.354.md`: start from its "Left for the next helper". Your step is the line `**2.354 ` in `docs/build/STAGE-2.md`; the look is `docs/design/divisions-by-place.md` section 1 (picture `team-place-390.png`) and the window's points above section X (S-414 a rough time beside every mile figure).

In this order (stop at 80 commands, commit what passes, write the note):

1. Mend the two failing `role-matrix.test.ts` rows for `teams.list_school_places` (read the failure first; the expected permission is written by hand).
2. Browser test at 390 of the front door: make 24 schools with `teams.create_club` in the test's own setup, paste 24 lines and read "24 of 24 schools have a place"; a line naming no school listed back unsaved; a two-choice town asked on the page; a scorekeeper and a visitor see none of it. Pictures of the page at the four sizes. Run `npm run test:web` for the page-step rows and the harmful-text browser test.
3. The team page's "Where the team is (staff only)" (home gym, a ZIP or town, no place yet; "Found", nearest and farthest with rough time) and the venue form's ZIP field, with their browser test at 390. Keep the team page under its 200 KB (it is 199.4): new code in its own small component loaded only on that page, or server-rendered; run `npm run build:web` then `node scripts/page-size-budget.mjs`.
4. A double tap on a place save must not show "changed since read" to the person: make the second tap harmless.
   Before your last commit run `npm test` WHOLE (the root node tests: `tests/command-tests.test.mjs` needs a test file importing each new command or read file directly), vitest of `packages/core`, `packages/database` stores, `apps/web`, `npm run check`, `npm run typecheck`, prettier on every file you commit.
   Your numbers: T-1126 to T-1129, S-433, S-434 (left from part 1).
