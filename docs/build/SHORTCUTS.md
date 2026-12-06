# Known shortcuts

Where the product cuts a corner today, and which step ends it. T9 section 10 asks for this
list (T-192). It is for the next builder and for the founder: before you trust a part of the
product, look here for what was never tried.

Written by step 2.143 on 2026-12-05 from: every "Not done", "not verified", "stand-in only",
"LEFT:", "Low left", "follow-up for polish", "not tested", "not tried" and "Not run" note in
`LOG.md` and `STATUS.md` since stage 2 began; `polish.md`; and the lane notes under
`handover/lanes/`. A note that a later landed step already fixed is left out (checked in the
code and the plan). Small wording and layout nits stay in `polish.md` only; this page keeps
the ones where the product does less than it seems to, or where nobody has checked it.

**"Ends it"** names an open step of `STAGE-2.md` that covers the row. "No step yet" means no
open step covers it: the lead decides whether one is opened. Only 16 steps of stage 2 are still
open, so most rows say "no step yet". Later stages have no written plan yet (step 2.141 brings
T10 up to date); a row that belongs to one says so.

A **stand-in** is a small local copy of an outside service (the live-updates hub, the page
cache, the mail sender) used on this computer instead of the real one. A **hosted database**
is the real PostgreSQL at Supabase, as opposed to the small test database (PGlite) every test
here runs on.

## 1. Never run on the real services

Why: the build may only use made-up data and no vendor account (T-201); the test copy is opened
only in a session the founder starts. So these were built and tested against stand-ins.

| Shortcut                                                                                                                                                                                                                                                                  | Where                                                 | Ends it                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------- |
| Almost every database change since stage 2 began (migrations 0041 to 0069, the races, the restore's role statements, the fence) has run only on the small test database, never on a hosted one. Lane notes from 2.133 to 2.324 each say "not tried on a hosted database". | `supabase/migrations`, `packages/database`            | No step yet: needs the founder's online session ("Needs the founder")           |
| Races between two saves at the same moment are reasoned, not run: the test database has one connection (2.71, 2.133, 2.137, 2.150, 2.242, 2.243). Two possible deadlocks (2.71) never run.                                                                                | `packages/database/src/stores`, `tests/real-postgres` | No step yet (2.208 part 2's committed cases run on this computer's server only) |
| Live updates use the local hub; the Supabase live-updates adapter has never talked to Supabase, and the local hub checks permission only when a stream opens.                                                                                                             | `packages/providers/src/live-updates`                 | 2.124                                                                           |
| The game page asks the server again every few seconds instead of listening, so viewers see plays up to about 7 seconds late (the spec says about 2).                                                                                                                      | `apps/web` game page, `app/api/v1/live`               | 2.116 (after 2.124)                                                             |
| The page cache's Cloudflare adapter is tested against made-up answers only.                                                                                                                                                                                               | `packages/providers/src/page-cache`                   | No step yet (2.83's report must list it)                                        |
| The Supabase sign-in adapter was built against Supabase's documents, never against the live service; the worker's "delete my account" call to it is not set up on the test copy.                                                                                          | `packages/providers/src/sign-in/supabase`             | No step yet: founder's online session; 2.83 lists it                            |
| The mail sender (Resend) adapter is unverified; whether an email arrived needs the founder's domain records.                                                                                                                                                              | `packages/providers` email                            | No step yet: "Needs the founder" (from 2.137)                                   |
| The bot check (Turnstile) and the real Google sign-in round trip were never tried on a host; the bot check's log line is seen only online.                                                                                                                                | sign-in pages, script policy (2.98, 2.163, 2.235)     | No step yet                                                                     |
| The job queue (pg-boss) has not run on a hosted database; who creates its schema there and the worker's own login are founder steps.                                                                                                                                      | `packages/database/src/queue`                         | No step yet: "Needs the founder" (from 2.112, 2.91)                             |
| No speed or size figure has ever been measured: how long a tap takes to show, how fast a public page opens on a slow phone.                                                                                                                                               | whole product                                         | 2.215                                                                           |
| The new start-up safety check, the sign-in try limits and the code-ask caps were tried only on made-up data.                                                                                                                                                              | `apps/web/src/server/startup.ts`, sign-in             | No step yet: "Needs the founder" (from 2.234, 2.238)                            |

## 2. Never tried on a real device or browser

Why: this machine has one browser (Chromium) and no phone; touch is imitated.

| Shortcut                                                                                                                                                                                   | Where                                | Ends it                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ | -------------------------------------------------------------------------------------------- |
| No screen has been used on a real phone or tablet in a hand: long press, double-tap zoom, the horn heard, the scoring screen at a table (2.35, 2.36, 2.189, 2.266, 2.279).                 | scoring screen, all pages            | No step yet: the founder's checklist (keyboard only, screen reader, iPhone Safari) from 2.63 |
| Safari and Firefox never tried: dragging games in the schedule (2.173), right-to-left numbers (2.190), the menu's tap-to-close on iPhone (2.172), the game copy download on iPhone (2.70). | schedule grid, public pages, tracker | No step yet                                                                                  |
| The drag-cancel on the scoring screen's court is proved by reading the code only (Chromium ends a mouse press on redraw).                                                                  | `apps/web/src/features/tracker`      | No step yet (try a touch drag at the founder's walk)                                         |
| A real screen reader was never used (the "How to score" button, the import preview cell, the set-up badge).                                                                                | 2.144, 2.266, 2.277                  | No step yet                                                                                  |
| A language other than English was never tried (the time zone line, all messages).                                                                                                          | `packages/site/src/messages`         | No step yet (a later stage)                                                                  |
| The command-line tools for the transfers and the practice site were never run on Windows, the founder's computer.                                                                          | `scripts`, 2.260, 2.294, 2.295       | No step yet                                                                                  |

## 3. Game night: the scoring screen and the tracker

Why: the scoring screen was built to the founder's first test first; the rarer cases were left
with a note.

| Shortcut                                                                                                                                                                                  | Where                                                  | Ends it     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------- |
| In a reopened tracked game the scoring screen offers no stand-in player to pick, so a scorer can record that side's team plays but not a stand-in's basket (2.233).                       | tracker roster read                                    | No step yet |
| The transfer does not compare the other side's totals with the tracker's at run time (2.233 part 1, item 3).                                                                              | transfers                                              | No step yet |
| A corrected play lands in the period the game ended in, so a foul moved from Q1 counts toward the last period's team fouls (2.65).                                                        | `packages/core` games                                  | No step yet |
| After a whole game, when the device storage cannot be read at a load, recovery falls back to the engine's last 300 commands (2.61).                                                       | `tracker-controller.ts`, `packages/sports` live engine | No step yet |
| A takeover between two returns of the signal during an offline reload is not tested; the worst night (one device records while the other is still offline) is not tested (2.61, 2.148).   | tracker queue                                          | No step yet |
| Two tabs of the same scorer have no guard against each other (2.242).                                                                                                                     | tracker device storage                                 | No step yet |
| A half-typed player name in the Players panel stays on a shared device for the next scorer (drafts kept by game, not person) (2.118).                                                     | `players-form.ts`                                      | No step yet |
| The 5-second Reopen retry has no test of its own and uses the window's timer, not the controller's clock (2.37 part 2).                                                                   | `use-end-game.ts`                                      | No step yet |
| The tracker's new words and held taps for a shut league are tested on the server's answer only, not in a browser (2.212).                                                                 | tracker                                                | No step yet |
| Plays uploaded before migration 0068 carry no mark, and one narrow gap (a changed client naming plays another account uploaded) is left open by T-990 (2.244).                            | `game_events`, upload                                  | No step yet |
| The last-minutes clock sign at a period change, in overtime and with the clock set by hand was checked by reading only; no read-only page shows the clock mode to a second device (2.69). | tracker clock                                          | No step yet |

## 4. Results afterwards: box scores and the grid

| Shortcut                                                                                                                                                                        | Where                                     | Ends it     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------- |
| A person on both teams' rosters gets one line in a game (the table allows one line per person per game), so one did-not-play line and one grid row (2.30, 2.64).                | `player_game_stats_once` (migration 0010) | No step yet |
| The put-back offer never expires on a box score corrected on purpose; the 4 MB and 16 KB sheet limits are not tested to refuse (2.229).                                         | box score sheet                           | 2.327       |
| The grid's 2-point column is headed with the raw key "fg2"; nothing warns before a grid save that changes a final game's winner (2.247).                                        | box score grid                            | 2.327       |
| In a read-only league a tracked game has no way to its grid, and a called-off game gets an empty panel (2.253 review).                                                          | `box-score-page.tsx`                      | 2.327       |
| Correcting a game in the grid, a box-score game corrected, a mercy-rule game with the clock switched and a game copy uploaded from another browser have no part-B browser walk. | browser tests                             | 2.81        |

## 5. Schedule, teams, people and imports

| Shortcut                                                                                                                                                   | Where              | Ends it     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ----------- |
| Generating a schedule has no browser walk; the generator job is tested only through its command, not on the real stores (2.74).                            | schedule generator | 2.81        |
| A people import undone and a team removed and restored have no part-B browser walk; the people import on the database has no end-to-end run (2.75, 2.296). | imports, bin       | 2.81        |
| A home-and-away-swapped game is not counted as already scheduled (2.166).                                                                                  | fixture import     | 2.326       |
| A venue going to the bin is held by nothing while its courts have games (by reading, 2.230).                                                               | `remove-venue.ts`  | 2.326       |
| The next publish can silently undo a postponement of a ticked game (2.237 review, by reading).                                                             | schedule publish   | 2.326       |
| Two tabs used at the same moment can show one tab the other's answer in the bin (2.155 part 5).                                                            | bin notices        | No step yet |
| The admin's home reads up to 100 full people rows to count walk-ups (2.129 part 2).                                                                        | admin home         | No step yet |

## 6. Public pages, the site editor and design

| Shortcut                                                                                                                                                                          | Where                      | Ends it                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------- |
| With scripts off, a missing team or player, a hidden season, a missing page and `/admin/<no area>` still draw nothing (a missing game and the tracker's 403 were done in part 2). | `not-found.tsx`, refusals  | 2.217                              |
| Every league page is drawn for each request and none may be kept by a shared cache, because the signed-in account button is drawn into the page.                                  | layouts, proxy             | 2.176                              |
| Faraj's starting pages do not yet place the champion card and bracket blocks.                                                                                                     | site blocks (2.307, 2.309) | 2.300 (the block list)             |
| The trophy block has no 3D style yet.                                                                                                                                             | site blocks                | 2.310 (waits for the founder)      |
| Players have no faces.                                                                                                                                                            | rosters, player pages      | 2.280 (waits for permissions)      |
| Edit site's release made by staff says "someone who no longer has a role here" (2.324).                                                                                           | site editor history        | 2.328                              |
| The phone preview at 390 wide is cut at its right edge and is not a true phone layout (2.324).                                                                                    | site editor preview        | 2.330                              |
| Dragging blocks in Edit site, one long About text and media are listed as "not in yet" on the walk pages.                                                                         | site editor                | No step yet (media: a later stage) |
| A white or pale team in a light design gets a gray bar; the game page's play rows share the fitted colors with no test of their own (2.272).                                      | team colors                | 2.330                              |
| Inline styles stay allowed by the script policy, a meter refresh cannot be stopped by it, and there is no report address (2.235, T-984, T-985).                                   | script policy              | No step yet                        |
| `/find` and a sitemap do not exist; when built they must leave out demo and test-copy leagues (2.60).                                                                             | platform pages             | No step yet (a later stage)        |
| A player on two teams with different name settings could get a link to a page that refuses them (untested; no made-up league has the case) (2.131).                               | player pages               | 2.329                              |

## 7. Children's names and privacy

| Shortcut                                                                                                                                                                     | Where                | Ends it     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ----------- |
| An adult league that already had a child and an old yes before step 2.243 keeps both; no one-off check (2.243). Worth one check of the test copy.                            | name policy          | No step yet |
| A youth league whose rule hides surnames, and a kept page after the setting turns off, were not tried for the awards page (2.305).                                           | awards pages         | 2.329       |
| Old-site award notes are shown to every holder of "content.edit", though names now need "people.read" (T-921).                                                               | awards, transfer     | 2.329       |
| A record entered just before an erasure commits can still record the address key (narrow, not tested) (2.137); erasing a person keeps `email_deliveries.address_key` (2.63). | erasure, kept emails | No step yet |

## 8. Accounts, settings and sign-in

| Shortcut                                                                                                                                                       | Where             | Ends it         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | --------------- |
| Suspending a league, opening one for support, taking back a short name and a "Report this league" link do not exist yet; the staff actions run only from code. | staff tool        | 2.136 (stage 5) |
| A league saving `Asia/Kolkata` is stored and shown as "Calcutta" (2.165).                                                                                      | league time zone  | 2.328           |
| Changing the time zone moves the shown hour of every game already entered, and Profile does not say so (2.125).                                                | Profile           | 2.328           |
| Old one-time form answers are swept only by the league's next save or purge (2.251, 2.235).                                                                    | kept form answers | No step yet     |
| The retired trackers (the old standalone server, `apps/varsity-preview`, `apps/varsity-hosted`) are still in the repository.                                   | `apps/`           | 2.142           |

## 9. Moving leagues in (transfers)

| Shortcut                                                                                                                                                | Where                                        | Ends it                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------- |
| The Faraj totals check and the history transfer were never run end to end on a real export or into a hosted database (2.79, 2.80, 2.258, 2.284, 2.286). | `scripts`, `packages/database/src/transfers` | No step yet: "Needs the founder" (the practice transfer) |
| The association demo's third run (Al-Hadi's real games) needs the platform's real database (2.271).                                                     | `docs/operations/association-demo.md`        | No step yet: "Needs the founder"                         |
| The hosted transfer test was corrected but not run: run it before the real transfer (2.284).                                                            | `tests/real-postgres`                        | No step yet                                              |
| A database seed still saves "minimum games 1", so no seeded league proves the 0 start through a real ranking (2.263).                                   | `seed-season-under-way.ts`                   | No step yet                                              |

## 10. Tests that check less than they seem

| Shortcut                                                                                                                                                             | Where                                   | Ends it     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------- |
| GitHub does not run `npm run test:real-postgres`; a broken restore rehearsal went unseen once (2.257 added a plain test for new schemas only).                       | CI                                      | No step yet |
| Browser tests that use the real clock and a game dated from now were not run between 00:00 and 03:00 league time; one uses yesterday in UTC (2.249).                 | `tests/browser`                         | No step yet |
| Three of the fence's policy comparisons are tested by nothing (2.238 review).                                                                                        | `check-fence.ts`                        | No step yet |
| The game-night test's "Final, 10 to 7" only checks that both numbers appear, and the takeover is by the owner, not a second scorekeeper (2.62).                      | `game-night-test.mjs`                   | No step yet |
| No test runs the transfer command as a child process and searches its whole output for planted secrets; its stop on a closed window is built and not tested (2.206). | transfer script                         | No step yet |
| The association's "start time stays under about two minutes" is not tested end to end (2.294 review).                                                                | `startup.test.ts`                       | No step yet |
| Accessibility checks on every new part-B screen.                                                                                                                     | browser tests                           | 2.81        |
| Records for stage 2's technical choices (settings, the live-updates stand-in, cache labels, device storage, transfer formats) and the spec's catch-up items.         | `docs/architecture/decisions`, the spec | 2.82, 2.100 |

## How each stage report says how the tidying fifth was spent

T-192 keeps about a fifth of each stage for tidying what the stage revealed. Each stage report
(the runbook's section 7; for stage 2, step 2.83) has a short section "Tidying (T-192)" that
says, in plain numbers: how many of the stage's landed steps were tidying (fix rounds on landed
work, polish batches, steps opened from reviews and audits) out of all of them, and whether that
is above or below a fifth; how many rows of this page and lines of `polish.md` there were at the
stage's start and at its end, and which rows were closed; and what was left on purpose, with the
reason. If the stage spent less than a fifth on tidying, the report says so plainly and names
what was put first instead.
