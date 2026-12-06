# Stage 2 report — a season from start to finish

Written on 2026-12-06 by a review session that did not write the code (step 2.83, T-181). For the founder first; the last section is for the technical lead.

## In short

- **Nearly all of stage 2's planned building is done.** 319 of the plan's 328 steps have landed. Of the nine still open, six wait for you (2.280 players' faces, 2.310 Faraj's 3D trophy, 2.215 the measured figures, the online halves of 2.116 and 2.124, and 2.142, which waits for this review and for the season's end), one is our own staff tool for stage 5 (2.136), one is a small fix still being built (2.330, the Edit site phone preview; its second part had **not** landed when this report was written), and this review is the last.
- **Stage 2 is not finished, and cannot be finished by the build alone.** Its exit test asks for things that need you and real places: the demo league with the real teams and Al-Hadi's real season in it, Al-Hadi's staff signed in with their roles, a rehearsal game scored on real phones (bad Wi-Fi included), one real game scored on the platform, and Faraj's whole history moved into a hidden league with every total matching. The tools for all of that are built and tested on made-up data. None of it has been done for real yet.
- **The biggest gap is the online test copy.** Nothing of the new product has run on a hosted database since 2026-11-13, when the first nine of today's 69 database files were tried there. Everything since has run only on this computer. One sitting with you, about two hours of the lead's time, would try most of it at once (finding F1).
- **The code keeps its rules well.** The automatic checks for the code's rules all pass on 3,265 files, and a hand sample found nothing they miss except some tests kept in the wrong place (finding F4).
- **Your part** is the checklist near the end. Most items are short; several are one session you start, with the lead beside you.

## What now exists

All of this is in the repository and checked on GitHub's machines every time something is pushed. It runs on this computer on made-up data; see "What could not be verified" for what has not run online.

- **Setting up a league and its season.** Making a league and publishing it, its privacy settings, a short set-up that asks "What kind of league is it?" (each question skippable), programs (hidden when a league has one), seasons, divisions, venues, the season picker, starting a new season, the admin home with its to-do list and search, "your leagues" and the account button.
- **People and teams.** Adding people and teams by hand, rosters and jersey numbers, importing people and teams from a spreadsheet with a preview and an undo, each team's choice of who sees its players' numbers (everyone, or staff only), and the rules for children's names (first name and last initial unless the admin confirms parents agreed).
- **The schedule.** Entering games by hand or from a spreadsheet, the editing grid with dragging, the schedule maker with its fairness report, rounds, rescheduling, postponing and cancelling, playoffs, and publishing.
- **Games, in three ways of recording them.** Live scoring on the new scoring screen (one scorer at a time, with a "take over" question, working offline as an app you can install on a phone), final score only, and the box score typed in afterwards. League game rules: the clock modes with a switch during the game, stopping the clock on fouls, the mercy rule, the foul limit. Saving a game to a file and loading it on another device. A league setting for adding players at the scorer's table.
- **Results.** Standings with tiebreakers (including the coin flip), statistics, corrections with reasons, forfeits, the bin, and the activity log screen.
- **Public pages.** Home, schedule, standings, teams and each team's page, statistics, each game and each player, with live scores (the local stand-in for live updates here; the real service is written but not switched on), the "start page for members" setting, and a first site editor (design, history, sponsors and awards pages).
- **Moving leagues in.** Al-Hadi's recorded games from the current tracker into a league on the platform, and Faraj's whole history into a hidden league, with a totals check that compares every team record and player total with the old site.
- **Getting online.** One program image for the website and the worker, a release command and a way back, the restore procedure (rehearsed here), health checks, the email service's delivery reports, a bot check in front of sign-in, and written procedures for each, all marked "not yet followed" until the session with you.

## See it working on your computer

1. Open a terminal in the repository's folder and run `node scripts/preview-web.mjs`. The first time takes several minutes.
2. Open `http://127.0.0.1:3210/north-valley` (not `localhost`): a made-up league with its schedule, standings, statistics, teams and games.
3. Tap "Sign in or create an account" and sign in as `owner@example.test` with the password `made-up owner password`. You now run every made-up league: the admin, the schedule grid, scoring a game, the bin, the activity log. Other made-up people (a scheduler, a scorekeeper, a coach, a member) are listed in `docs/operations/run-it-locally.md`, "Signing in as the made-up people".
4. For a guided walk, follow `docs/operations/first-test.md`: one made-up league from empty to a final table, with one game scored live, in about half an hour. A browser test does the same walk on every change.
5. Stop it with Ctrl+C. Nothing is saved: it starts fresh each time.

## What could not be verified without you or a real service

Every piece below was built and tested on this computer against a local stand-in or recorded answers. None has been tried against the real service.

| Piece                                                                      | Where it stands                                                                                                                                                     | What it needs                                                                            |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| The database on Supabase (the test copy)                                   | Files 0001 to 0009 were tried there on 2026-11-13. Files 0010 to 0069, the start-up safety check and the league fence's newer parts have run only on this computer. | The session with you.                                                                    |
| Sign-in on Supabase (adapter in `packages/providers/src/sign-in/supabase`) | Never run against Supabase: sign-up, codes, password change, email change, the wrong-guess limits, removing a deleted account's sign-in.                            | The test copy's keys, then the session.                                                  |
| Google sign-in                                                             | Built into the same adapter, never tried.                                                                                                                           | A sign-in key from your Google account.                                                  |
| Email (Resend adapter, and the delivery reports at `/api/v1/email/status`) | Never run against Resend. Outside production every email is kept on the machine, not sent.                                                                          | A Resend account, a domain, its SPF, DKIM and DMARC records, a second sending address.   |
| Live updates (Supabase Realtime publisher and its listening rules)         | Built (steps 2.124 and 2.116, part 1). Pages fall back to asking every 5 seconds, which works.                                                                      | The session: "Allow public access" off on the test copy, then a play on a second screen. |
| The page cache (Cloudflare adapter)                                        | Tested against made-up answers only.                                                                                                                                | A Cloudflare account, then the session.                                                  |
| The bot check (Turnstile adapter)                                          | Never tried on a host.                                                                                                                                              | A Cloudflare account, then the session.                                                  |
| Error reports (Sentry adapter)                                             | Never run against Sentry.                                                                                                                                           | A Sentry account.                                                                        |
| The job queue (pg-boss) and the worker on a hosted database                | Runs here. The worker's own login and its rights are lines for you to run in Supabase.                                                                              | The session.                                                                             |
| The certificate check on the database connection                           | Rehearsed here with a certificate made for the rehearsal.                                                                                                           | Supabase's certificate file from its dashboard.                                          |
| Hosting (Render) behind Cloudflare, a release and going back               | The image, the release command and the way back are built and rehearsed here.                                                                                       | Render and Cloudflare accounts, then the session.                                        |
| Restoring the database                                                     | Rehearsed here (`npm run rehearse:restore`). Never followed from the test copy.                                                                                     | The session.                                                                             |
| Phones, Safari, Firefox, a screen reader, Windows                          | This machine has one browser (Chromium) and no phone. No screen has been used on a real phone in a hand.                                                            | Your rehearsal on real devices.                                                          |
| Speed and size figures                                                     | Never measured (step 2.215).                                                                                                                                        | The session, for the online figures.                                                     |

`docs/build/SHORTCUTS.md` lists every corner that is cut today, with the step that ends it.

## What the review found

Severity: **High** means the stage's exit test cannot pass until it is fixed. **Medium** means it must be fixed before real people use the product. **Low** is tidying.

### The exit test, line by line (T10, stage 2)

| What the exit test asks                                                                    | Built and tested on made-up data                                                                                                                                                                                                                                                                                             | Done for real?                                                              |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| The demo league exists with every TCSAAL varsity boys team and its results                 | `docs/operations/association-demo.md`, drilled on made-up data on 2026-12-06 (step 2.82); `packages/database/src/transfers/association-demo.test.ts`, `seed/simulate-association.test.ts`, browser test `simulated-association`. Other schools' results: see F2.                                                             | No. Needs the platform's own Supabase project and the school's written yes. |
| … and Al-Hadi's real season in full                                                        | `packages/database/src/transfers/transfer-tracker-games.test.ts`, `core/src/modules/imports/run-tracker-transfer.test.ts`, `docs/operations/run-the-al-hadi-transfer.md`.                                                                                                                                                    | No. Your own run, after the school's yes.                                   |
| Al-Hadi's staff have accounts and roles                                                    | Invitations and roles: browser tests `admins-invitations`, `scorekeepers`; `packages/database/src/stores/role-matrix.test.ts`.                                                                                                                                                                                               | No. Needs sign-in on a hosted database and real email (F1).                 |
| A full rehearsal game scored on real devices, including the bad Wi-Fi test                 | Browser tests `game-night`, `bad-wifi`, `bad-wifi-visitors`, `tracker-offline`, `takeover-question`; `docs/operations/game-night-checklist.md`.                                                                                                                                                                              | No. Real phones, with you.                                                  |
| A real game scored on the platform                                                         | Everything above.                                                                                                                                                                                                                                                                                                            | No.                                                                         |
| Faraj's whole history in an unpublished league; every team record and player total matches | `packages/database/src/transfers/source-totals.test.ts`, `core/src/modules/imports/compare-source-totals.test.ts`, `seed/transfer-into-draft-league.test.ts`; `docs/operations/transfer-faraj-history.md`. A practice run of the real export by your window on 2026-11-30 came out short; steps 2.259 and 2.260 mended that. | No. The hosted run is yours.                                                |

The parts A and B lists of T10 are each covered by landed steps and their tests (browser tests `fixture-import`, `schedule-generate`, `people-import`, `final-score-only`, `archived-box-score`, `mercy-rule`, `mercy-and-stop-clock`, `game-copy`, `bin-screen`, `activity-log`, `live-game`, `staff-numbers`, `public-pages-on-database`, among the 142 browser tests). "Offline as an installable app" is built (`app/[league]/score/manifest.webmanifest`) but never installed on a real phone.

### Findings

**What held up well.** The automatic rule checks (one-way dependencies, modules used through their `index.ts`, no league named in code, no SQL outside `packages/database`, no hand-written league addresses, no screen text in components, no `any`, every league endpoint behind the league gate) pass on 3,265 files. A hand sample found no league named outside the three old files the check lists on purpose (the old tracker, removed by step 2.142), no SQL text and no vendor library in `packages/core`, no account or league taken from a request body, and no file name that breaks the naming rule.

**F1 — High. Nothing new has run online since 2026-11-13, and the steps to try it are spread over many places.** The online halves of 2.116 and 2.124 (live updates: "Allow public access" off, the publishable key), the email delivery secret `EMAIL_CALLBACK_SECRET` (2.137), the worker's `grant sign_in_store` (2.91) and its Supabase keys (2.133), the start-up safety check (2.238), the sign-in limits (2.234) and the restore (2.210) are each written only in "Needs the founder" in `STATUS.md`; no page in `docs/operations/` names the live-updates switch, the publishable key, the delivery secret or the worker's `sign_in_store` right. The session with you would have to be assembled from a status file. **Proposed step 2.331.**

**F2 — Medium. The association demo does not say how the other schools' results get in.** The exit test asks for every TCSAAL varsity boys team "and its results". `association-demo.md` loads the member schools, a spreadsheet of Al-Hadi's games and Al-Hadi's tracker games; it never loads the games between two other schools. The spreadsheet import can carry final scores (its `Home score` and `Away score` columns), so the product can do it, but no drill has tried loading them alongside the Al-Hadi transfer. **Proposed step 2.332.**

**F3 — Low. `SHORTCUTS.md` lists corners that may already be mended.** One row ("three of the fence's policy comparisons are tested by nothing") was already mended: the test `(b) refuses a fence policy whose roles alone were changed` in `packages/database/src/db/check-fence.test.ts` fails when the comparison is broken by hand (seen in this review). **Fixed here: the row is removed.** Twenty more rows name as "Ends it" a step that has since landed (2.81, 2.82, 2.100, 2.176, 2.208, 2.217, 2.300, 2.326 to 2.329) and were not each re-checked. **Proposed step 2.333.**

**F4 — Low. 59 of the 218 commands and reads in `packages/core` have no test file beside them** (CLAUDE.md: "one command or query per file, test beside it"). All but one are tested elsewhere, mostly in the grouped database tests under `packages/database/src/stores/`. The one exception, `content/queries/read-sponsors.ts`, was proved only by its permission rows. **Fixed here:** `read-sponsors.test.ts` beside it (archived league says "may not change", an unknown season, refused readers see no sponsor), seen failing when the code was broken by hand. The rest: **proposed step 2.334.**

**F5 — Low. GitHub does not run the tests on a real PostgreSQL server** (`npm run test:real-postgres`; a broken restore rehearsal went unseen once, 2.257), so the races between two saves at the same moment are run only when someone runs them by hand. **Proposed step 2.335.**

**Note for the lead (no step).** Step 2.142 (retiring the old trackers) needs this review; it still must wait for the season's end and a release in a session the founder started.

### Tidying (T-192)

About 95 of stage 2's 319 landed steps are tidying by their names (fix rounds, steps opened from reviews and audits, polish and shortcut steps), about 30%, above the fifth T-192 keeps. `polish.md` was started on 2026-11-22 and holds about 310 one-line items today; `SHORTCUTS.md` was started on 2026-12-05 with about 72 rows, one removed by this review. What was left on purpose: the rows that need real services, real devices or you (sections 1 and 2 of `SHORTCUTS.md`).

## Your checklist

Only you can do these. None of them stops the building meanwhile. The full text of each is under "Needs the founder" in `docs/build/STATUS.md`.

**On your own, short:**

1. **The school's written yes** to showing Al-Hadi's players, and in which form (full names, or first name and last initial). One email. It is needed before Al-Hadi's real season, the demo or players' faces go anywhere.
2. **Players' faces (step 2.280):** for children's photos, the school's written yes, the admin's confirmation that parents agreed, and TCSAAL's leave to reuse its pictures. Until then the step stays off for under-18s.
3. **Faraj's 3D trophy (step 2.310):** your yes to bringing your old site's trophy code and pictures into this repository, which anyone can read.
4. **Two-step sign-in** for GitHub, the recovery email and Supabase, then each new account; **the shared password vault** with emergency access (from stage 1).
5. **Accounts, each with its price checked first:** Render, Cloudflare, Resend and a domain; Sentry and an uptime checker if wanted. For email: the domain's SPF, DKIM and DMARC records and a second sending address for account mail.
6. **The platform's own real Supabase project** (for the demo's real run and real leagues). It may cost money.
7. **For the test copy:** a new database password kept only in your vault, and Supabase's certificate file.
8. **Decide** on leaked-password protection (T-85) and on continuous backup's cost (T-153); a Google sign-in key when wanted.
9. **Read** the Terms and Privacy pages, the promise an admin makes before children's full names are shown, and the "Decided for you" answers in `docs/specs/v1/DECISIONS.md`. Say yes or name what to change. The offensive-words list is public; say if you mind.
10. **The lawyer:** children only (the legal brief's questions 16 to 19 and 30), and question 13 (who tells whom after a leak).
11. **The business's five first questions** in `docs/build/audits/business.md`, section 7.
12. **The scoring pilot:** "release the pilot" in a session with no game in the next 24 hours, or take it down.
13. **Habit, once real leagues are on:** a weekly dated dump of the database kept off the computer.

**Sessions you start, with the lead beside you:**

14. **The online session on the test copy (about two hours; F1 makes it one page).** Bring the test copy up to the newest database files; start the website once (the start-up safety check) and the worker (its login, `worker_login`, `grant sign_in_store`, `SUPABASE_URL` and `SUPABASE_SECRET_KEY`); a sign-in, a reset and five wrong codes; an invitation sent and accepted; live updates (the online halves of **2.124 and 2.116**: "Allow public access" off, then a play on a second screen within two seconds); the email delivery secret; a release and going back; the restore into a scratch project; **the figures of step 2.215**; the uptime checker pointed at `/api/v1/health/everything`.
15. **Making the first leagues** on the test copy (`docs/operations/make-a-league.md`; you type the addresses and passwords).
16. **Faraj's history into the test copy** (`docs/operations/transfer-faraj-history.md`: a dry run, `--apply`, the totals check), then into the real project.
17. **The association demo's real run** (`docs/operations/association-demo.md`, run 3), after the school's yes.
18. **A rehearsal game on real phones,** bad Wi-Fi included, then **one real game** scored on the platform. Never within 24 hours of an Al-Hadi game for any release.
19. Then say whether stage 2 passes.

## For the lead: details of the proposed steps

Numbers 2.331 to 2.335 are proposals only; STAGE-2.md is not changed by this step.

| Step  | Name                                   | In one line                                                                                                     | Severity |
| ----- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------- |
| 2.331 | One page for the online session        | Every online half and founder line in one ordered procedure in `docs/operations/new-test-copy.md`.              | High     |
| 2.332 | The other schools' results in the demo | Load and drill the games between other schools, with scores, beside the Al-Hadi transfer.                       | Medium   |
| 2.333 | Shortcuts sweep                        | Re-check the 20 rows whose "Ends it" step has landed; remove or re-point each.                                  | Low      |
| 2.334 | Tests beside their commands            | A test file beside each of the 58 core commands and reads that have none, or a recorded rule for grouped tests. | Low      |
| 2.335 | Real-server tests on GitHub            | Run `npm run test:real-postgres` in CI.                                                                         | Low      |

- **2.331 One page for the online session.** Add to `docs/operations/new-test-copy.md` (and `render-test-copy.md` for settings), in order: the live-updates switch ("Allow public access" off) and `SUPABASE_PUBLISHABLE_KEY` (2.124, 2.116 part 2's done test: a play on a second screen within two seconds); `EMAIL_CALLBACK_SECRET` and the delivery callback address (2.137); `grant sign_in_store to worker_login` (2.91) and the worker's `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (2.133); the start-up safety check's first start (2.238); a sign-in, a reset and five wrong codes (2.234); the restore into a scratch project (2.210); the online figures (2.215); the uptime checker. `scripts/rehearse-test-copy.mjs` follows the new order where it can. A test (as `tests/first-test-words.test.mjs` does for words) that every "Needs the founder" item naming the test copy appears on the page. _Spec: T8 §11, T-165. Needs: nothing new. Migration: no. Folders: `docs/operations`, `scripts`, `tests`. Done test: the page lists each line above; the rehearsal passes. Model: opus, medium._
- **2.332 The other schools' results in the demo.** In `association-demo.md`, a step that loads every league game between two other schools with its final score (the import's `Home score` and `Away score` columns), and a drill on the made-up association (Larkvale) that does it together with the Al-Hadi transfer: the table shows every school with its record, Al-Hadi's games still transfer, and no game is doubled. _Spec: T10 stage 2 milestone, F-4, F-6. Needs: 2.271, 2.82. Migration: no. Folders: `docs/operations`, `packages/database/src/transfers`. Done test: the drill's table matches by hand-made sums. Model: opus, medium._
- **2.333 Shortcuts sweep.** For each `SHORTCUTS.md` row whose "Ends it" names a landed step: check the code, remove the row if mended, or re-point it to "No step yet". _Needs: nothing. Migration: no. Folders: `docs/build`. Model: sonnet._
- **2.334 Tests beside their commands.** Either a test beside each command and read in `packages/core/src/modules/*/{commands,queries}` that has none (scheduling drafts, rosters, awards and sponsors, forfeit keeping, standings reads), or a technical decision (T-1032 is free) that a grouped database test counts, plus a structure check that each command file is imported by some test. _Spec: T2 (CLAUDE.md "Rules for all code"). Needs: nothing. Migration: no. Model: sonnet._
- **2.335 Real-server tests on GitHub.** A job in `ci.yml` that starts PostgreSQL and runs `npm run test:real-postgres` (the races, the restore rehearsal's role statements, the fence guard). _Spec: T9 §3. Needs: nothing. Migration: no. Folders: `.github/workflows/ci.yml` only. Model: opus, medium._

The founder's checklist above also belongs under "Needs the founder" in `docs/build/STATUS.md` (runbook, section 9); most of it is there already.
