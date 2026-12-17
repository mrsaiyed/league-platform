# Polish: small things left by reviews

One line each (USAGE.md, rule 9). Done in batches; a line is removed when it is done.

- 2.196: no made-up game shows the typed-score sentence or the team-turnover sentence on a game's page, so nobody has looked at either at 390 wide; add one to the made-up data and to the pictures, and look.
- 2.37 part 1 (review by use, 2026-11-22): right after a question appears on the scoring screen its "Keep playing" looks greyed for a moment while it ignores taps; a tired scorekeeper may read it as "backing out is not allowed".
- 2.37 part 1 (review by use, 2026-11-22): after End game, "Take back End game" and one basket with no connection, the banner said "3 to send" for what a person counts as one play.

- 2.37 part 1 (confirming look, 2026-11-22): the queue clears its "sent without an answer" mark when a later resend gets the app's own refusal (signed out, version refused); a Take back after that could drop an End the first send delivered (it corrects itself at the next reload): clear marks only on per-command answers (tracker-queue.ts about line 493), and give the queue a unit test of its own for the mark and the online flag.

- 2.50 (People screens, left by the fix round's part 2): the roster's name link on a team's page is not yet 44 high; the remove button stays red after a tap on a touch screen; the count line above the list counts the page shown, not the whole league.

- 2.50 (the confirming look, 2026-11-22): on a person's record the line under "Child or adult" ends with two full stops when the name is shortened ("Public pages show: Marcus O.."); after "someone else changed this person's details", a box the person did not touch quietly takes the stored value with no mark that it changed meanwhile.

- Home page at 390 wide (seen on the simulated league, `/simulated`, 2026-11-22): after a season has ended "The next matchups" shows only a postponed game and the count reads "1 games to play".

- Seen by the first-test walk (2026-11-22): with a season's default statistics the scoring pad offers Team turnover, which shows in the play-by-play and in no total, and no screen switches a season to the full set of statistics; under each leader card the list ranks players who have 0 (step 2.199 may already cover it).

- Seen while fixing the phone tables (2026-11-22): the notes that explain level teams under each standings table are long, heavy paragraphs at 390; on the statistics page the sentence "Statistics count the games…" sits right against the leaders' lists with no space; a team's roster in the admin is one whole form for each player (17,000 pixels tall for a big team on a phone); a team page's roster column says "Player" on every row.

- 2.98 (left by its reviews): no test reads the code screen's own words when the bot check cannot be reached; the hosted wiring of the bot check's log line is seen only online.

- 2.206 (left by its review): no test runs the command itself as a child process and searches its whole output for planted secrets on a happy run and on a run where the stand-in echoes them back (the reviewer did it by hand: nothing leaked); the stop on a closed window (SIGHUP, SIGTERM) is built and not tested.

- From step 2.93's review (Lows): an http localhost site address is still taken in staging (allow it only when the server listens on this computer alone); the test-only fakes serveFakeSupabaseAuth and serveMadeUpDatabase are exported from the packages' entry files (a test-only entry file); the list of this computer's names is written twice (startup.ts onThisComputer, config-schema.ts thisComputerHosts); comments in bot-check-off.ts and bot-check.ts still say the first online copy has no bot-check keys; three browser tests keep their own wait for a title that the shared check now does.

- From step 2.205: on the test copy the made-up line stands only in the footer of the admin pages, out of sight while an admin types (consider it above the People forms); SignInScreen reads the ports itself (pass the flag in from the page).

- 2.37 part 2: the 5-second Reopen retry in use-end-game.ts has no test of its own and uses window.setInterval directly, not the controller's clock (code review L1).
- 2.37 part 2: the "not entered again" error (againRefused) stays on screen until the next tap, and its words do not fit the not-scoring case (code review L2).
- 2.37 part 2: the screen-level test that another scorekeeper is refused Reopen became an owner case (tracker-controller-end.test.ts); the server rule is still tested in core (code review L3).
- 2.37 part 2: every 5-second hold check still locks the game's row; a plain read would do until a write is due (code review L4).
- 2.37 part 2: the controller imports mayEnterAgain from a module that holds the play's words, and one test pins holdCheckMs <= 5000 (code review L5).
- 2.37 part 2: at 360x640 the second team's five is cut off by the pad while a notice shows (review by use).
- 2.37 part 2: "This game is final. Reopen it to make changes." shows where the panel says only the ender can reopen (review by use).
- 2.37 part 2: a device that lost the game learns that it ended only when "See who is scoring" is tapped (review by use).
- 2.37 part 2: the banner's "1 not saved" stands beside the notice's "1 play was not applied"; one word for both (review by use).
- 2.37 part 2: "Enter it again if it is needed" stands beside "Only the device scoring can enter these again" on a device not scoring (review by use).
- 2.239: the comment at the top of served-person-read-after-add.test.ts blames the database wrongly, and the test is slow and guards nothing the step changed; other-host-render.ts and T-298 should say the empty 404 also answers /signin, /account, /health and /api under a foreign Host; no unit test of the proxy's wiring

- 2.204: in tests/read-kept-emails.test.mjs a variable is still called dotted and a comment says a final dot is not asked; PostgreSQL throws on a NUL in an address where TypeScript answers false (both refuse)
- 2.203: the worker uses one 'not reached' sentence for host not found, timeout and unknown where the web app has one each; a tunnel to localhost gets around the localhost-only limit of PLATFORM_DATABASE_SSL=off (older behaviour)
- 2.37 part 2: when the 15-second look at a final game finds it live and nobody holds it, the device quietly becomes the scorer, as at first opening: decide whether it should ask
- 2.37 part 2: a device showing '<name> is scoring' never learns by itself that the game has ended
- 2.135: when step 2.91 runs the nightly deletion, the Privacy note may say again that someone never on a team's list is deleted for good after 30 days
- 2.95: the release does not refuse the transaction pooler (port 6543), though its run lock needs a session connection; only the pages and the driver's header say so
- 2.95: `samePlace` in `platform-database-guard.ts` does not match a `DATABASE_URL` written with a trailing dot after its host (the Supabase reference check still covers the tracker)
- 2.95: `platform.Dockerfile` gives all of `.next` to the node user, not only `.next/cache`, and `node:24-slim` is not pinned to a digest
- 2.95: the health address does not name the running version (Render's Events list shows it)

- 2.95: an empty answer at the password prompt for a database on this computer signs in silently with PGPASSWORD or .pgpass (release.mjs about line 111); a permission error while counting live games says 'what was applied is in the migration log' when nothing was applied (about line 152)
- 2.49: `packages/core/src/modules/scheduling/place-games.ts:59-62`: a draft names a court by its name, so after a rename the draft no longer holds the court, and drafts of old seasons hold a court for good: count only the current season's drafts, or have a rename update the draft
- 2.49: `apps/web/src/features/venues-area/actions.ts:208-237`: moving a court saves each court on its own (several activity entries, an order half-moved on a failure): one `reorderCourts` command like `reorderDivisions`
- 2.49: `apps/web/src/features/divisions-area/divisions-page.tsx:104-106`: putting a division back asks for `bin.restore` while A-5 says whoever may remove may restore (no effect today): change it as D-L6 did for venues
- 2.46: `staff-numbers-endpoint.ts:154` `.catch(() => null)` turns a failed read into the plain "nothing more" answer and tells an operator nothing: log an error code only, nothing from the request
- 2.240: no screen changes a league's contact email: the must-fix item and the refusal say to ask the people who run SR Leagues (`adminSettings.publish.check.contactEmail.cure`, `error.leagues.set_status.no-contact-email`). The email's own screen comes with step 2.125 part 2; change both sentences to point to it then.
- 2.240: the staff draft notice's link ("Publish it in League settings") shows an admin of one program only the must-fix list with no Publish button and nothing saying who can publish (the owner or a league-wide admin). Say so there, or point the notice elsewhere for them.
- 2.240: the Publish question (`adminSettings.publish.ask`) does not mention Find a league: that page is not built yet and no screen changes a league's listing (`leagues.listed`, U-10). When Find a league lists leagues, add for a listed league that it will be listed there, and where to turn that off.

- 2.163 (Low): a crafted link (?notice=signedOutEverywhere) shows any signed-out visitor 'You are signed out on every device'; show the everywhere and already-signed-out notices only right after the action (apps/web/src/app/(platform)/page.tsx:27, features/shell/signed-out-notice.tsx:20).

- 2.220 (Low): tests/varsity-hosted-libraries.test.mjs pins the resolved version exactly only for react-server-dom-webpack; the others are minimums (upward drift is not stopped); the pilot's lint has 7 warnings.

- 2.97 (Low): the invitation cookie lasts one hour, after which the page says to ask for a new link although the emailed link still works (invitation-request.ts:31); 'Cancel invitation' acts without a question; on the made-up database a failed email gives the admin an error page though the invitation was saved (made-up-invitation-mail.ts:110); anyone signed in who holds the link may accept with another address (T-226): ask the founder whether the admin role should require the invited address; a refused plain form answers 404, not 403; step 2.88's plan line should say it needs 2.96 and 2.97.

- 2.140 (Low): in local and test mode the 14 placeholder pages are served by the catch-all routes and the harmful-text test no longer opens them; an editor's admin home on a live league says 'Nothing to do here yet'; the sentence 'ask the league's owner' for a game whose team is in the bin names someone who has no screen to put a team back until step 2.77 (the bin screens) lands: reword it then.

- 2.221 (Low): question-times.ts prunes only up to the first fresh entry (bounded at 5000 all the same); the scripts-off 'second tap 800 ms later' check in ask-first-test.mjs can pass without testing when a redraw takes longer than 800 ms; ask-first-test.mjs hung once for ten minutes on the cloud machine (2026-11-23) and passed on the rerun: watch it; with scripts off a second tap a second or more later on a 'Yes' drawn where the button stood still goes through (record 094); no screen calls recordImportedScores yet, so the count of scores waiting for postponed games is shown nowhere.

- 2.224 (Low): the roster case's row order rests on where the database stores a rewritten row, not on an ORDER BY (a failure would be a loud SURVIVED, never a silent pass); the arrange step switches off foreign-key triggers (session_replication_role = replica); failureLines has no unit test of its own.

- 2.224 leftovers (review, 2026-11-23): the fence sweep never takes out the league filters inside database functions (game_tracked_past_marker, game_ever_decided, erase_account, take_jobs, access_list_names): sweep the migration functions too; a case's arrange holds all triggers, which also switches off foreign-key checks during arrange; fence-sweep.yml pins its actions by version tag, as ci.yml does.

- 2.56 leftovers (2026-11-23): the activity log could not be checked in a browser on the made-up world (it lists none) until step 2.77 part 2 lands; on a league where any scorekeeper may score any game, assigning only puts the game on their list: say so on the Scorekeepers page.
- The venues page is about 29,000 px tall on a phone at the simulated league's size (one whole form per venue; seen 2026-11-23).

- polish-4 leftovers (2026-11-23): the standings name column can take 60% of the box at 360 with seeds and 71% at 320 without (cap it: `min(…, 55cqi)` in table-css.ts near line 640, and check 320 and 360 with and without seeds in web-exit-test.mjs); `brokenNames` in simulated-league-test.mjs should also assert it found names; the footnote marks beside team names are 24 by 24, below the 44 the design asks.

- 2.77 leftovers (2026-11-23): no browser check yet for the taken-name link on the bin screen; whether a team named with markup reaches the activity log in the harmful-text browser test is unchecked (a unit test shows it as text); the From/To labels on the activity log are not styled like the picker labels.
- 2.77: the activity log's bin link on a publish entry is keyed on the season, so an older publish keeps it while another publish's removed game is still in the bin; use the revision's gameIds.removed.
- 2.77: restore-court answers court-venue-in-bin also when the venue is gone for good; it needs its own code and sentence.
- 2.77: tests/browser/people-on-database-test.mjs:365 searches whole pages for the ordinary word Sample; lengthen it.
- 2.77: not seen in a browser: an admin limited to one program in the bin, the 'its round was removed' sentence, restoring a division, venue or court.

- AN UNRELIABLE TEST, NOT SEEN AGAIN (2026-11-23): `be-made-up-person` (a sign-in test under `apps/web/src/server`) failed once under load in lane 2.56 and passed alone; `npx vitest run apps/web/src/server` then passed twice in a row (77 files, 1129 tests). Watch for it under load.

- 2.56: an award is not linked to a scheduled game; if that game is played later it counts twice (S-85 says so): link it or warn.
- 2.56: the public-pencil browser test covers only a league where scorekeepers cannot reopen; add one inside a tracker reopen window, and an admin limited to another program.
- 2.26: the refused-result test of clear-page-cache covers only a refusal before the event; a job rolled back after a later failure rests on leagues-store.test.ts.
- 2.60: there is no league error.tsx, so a league page's server error shows without the site notice.
- 2.60: site.notice has no protective order, so an archived or suspended league cannot add or remove its notice (R-26).
- 2.56: head-to-head tiebreakers read an overturned game as played (packages/sports/src/standings/order-teams.ts, the head-to-head step, from the games team-records.ts keeps); changing it needs the build plan's leave to change packages/sports.
- 2.56: when a season lists the coin flip before other tiebreakers, sports tries a flip at that step on the wider group, so a flip recorded for the final level set orders nobody there while Admin shows it in use (rebuild-season.ts withCoinFlipLast); accept flips only with coin-flip last, or work level sets out at that step.
- 2.56: record-coin-flip carries no version (two admins at once: the later bins the earlier's order with no "changed since"), and "drawn" is the web action's claim; carry the shown flip's id as the version and draw in core through a random port.
- 2.56: list-later-games reads every game of a year with no limit, twice per Games page load; games past 366 days are on no list though the note says "every game still to come"; "Only the first 100 are shown" does not say to choose a team. Cut in the query and word both notes truly.
- 2.56: coin-flip-test.mjs and later-games-test.mjs find some things on the whole page (getByText(name).first(), the "Later games" link by name though data-to-later exists); find them by their data- marks.
- 2.56: no lock between mark_team_left and add_draft_game (or publish), so a game added at the same moment as the mark can slip through; lock the team row in both.
- 2.56: the team-left refusals carry the team ids (add, put back, fixture import), but the schedule grid and import pages say "one of those teams" without its name: the grid's notice is built from fixed words in the address; name it from the page's own team list.
- 2.77 (review Low): `leagues.restore_game` counts the restored game in its schedule revision's `gamesAdded: 1` and `gameIds.added`, so a future revision history would call it a new game; count it only in `restoredFromBin`, or say in T-220 that "added" includes "restored".

- 2.56: head-to-head tiebreakers read an overturned game as played (packages/sports/src/standings/order-teams.ts): needs the build plan's leave to change packages/sports
- 2.102 (review Low): choose-password stops a password under 8 with the browser's own bubble (`minLength`, `sign-in-parts.tsx`), in the browser's words; drop `minLength` and let the server's refusal under the field say it (T-187).
- 2.102 (review Low): `scripts/shots.mjs --measure` measures league pages only (`publicPage`), so it cannot measure SR Leagues' own pages; let it take the platform pictures too.
- 2.102 (review Low): SR Leagues' own look (`platformDesign`, T-325) has no dark version: with a dark preference its pages draw light; add one or say in T-325 that there is none.
- 2.102 (review Low, league frame): the league frame's footer links "Terms" (36) and "Privacy" (43) are under 44 wide at 320 and 390; give them a 44 minimum width.
- 2.38 (review Low): `recent` keeps 300 ids (packages/sports live.ts), so after more than 300 commands offline under an ended session `carryOnTaps` lists the taps not saved though nobody else scored; compare by sequence instead of ids when the gap is larger.
- 2.38 (review Low): scoring started from the device whose opening is answered 401 (sign-in expired while away) turns read-only instead of M4's keep scoring with a sign-in link (tracker-controller.ts, the opening's 401 branch); the taps are kept.
- 2.38 (review Low): sign-out gives the whole clearing 1.5 s and each worker 1 s (sign-out-form.tsx); on a slow phone it can go before the kept pages are deleted, and an older worker can land a copy after; let the worker check the device mark (T-327) before it keeps a page.
- 2.38 (review Low): plays stored before T-327 name no maker and are now nobody's: never sent, listed to nobody, and not dismissable; they stay on the device until its storage is cleared; give them a clean-up after the 14-day keep.
- 2.38 (review Low): a waiting worker told to update could take over before the opening page saved its game; since T-328 an open page whose game is not stored yet holds it back, but a page opened in the moment between the check and `skipWaiting` can still meet a deleted lazy chunk and need a reload.
- 2.38 (confirming look, accepted): a device upgraded with kept pages has no device mark (T-327) until a signed-in page loads with a signal, so until then a reload with no signal shows the plain offline page, the safe side.
- 2.38 (confirming look, Low): the tracker marks the device with its page's account once the server first answers (tracker-opening.tsx, `writeDeviceAccount`), not with who the server says is signed in, and without `markSignedInHere`'s forgetting; a page opened with no signal whose first answer comes after someone else signed in on another tab marks the earlier person, which only keeps kept pages and games hidden (the safe side) until a page with the account button loads; mark from the server's answer instead.
- 2.61 (review Low): the T-329 fix rests on lists of ids: when the storage cannot be read at a load (`waiting === null`) or the tab closes between keeping the state and keeping the scoring, it falls back to `state.recent`, which the engine caps at 300 commands (`packages/sports/src/basketball/live.ts`), so after a whole game scored from the kept state the oldest taps the server took could show twice until the next load; rare, untested.
- 2.61 (review Low): a takeover between two returns of the signal during an offline reload is not tested (the unit test plays one return and two, the browser test neither for sure, its timing varying).
- 2.61 (review Low): the bad Wi-Fi test's cuts are Chromium's offline switch and Playwright's interception of the page's `/commands`; a send from the worker, a real phone's half-dead radio, `performance.now` moved on and a really discarded tab (`location.reload()` stands in) are not imitated.
- 2.61 (review Low): the seed replays the bad Wi-Fi test's cuts, not their timing; a failing run prints the order of events, enough to read, not to replay.
- 2.61 (review Low): the bad Wi-Fi test's scripted game has no substitutions, clock, periods or end of game: minutes (T-281), the clock's taps and taking back the End are not played under cuts.
- 2.61 (review Low): a wake from `online()` that comes while a send with no signal is still failing is swallowed by that send's retry wait (the queue sends at its end, seconds later, up to 30 s): not a loss, not changed.
- 2.62 (review Low, partly done in its fix round): game-night now reads the play's words on the second screen, but those words are only "Hawks scored 2"; nothing reads the second screen's foul line or a player's line as each play lands.
- 2.62 (review Low, after its fix round): game-night reads the final as the scoreboard's two scores, but its standings check counts only games, wins and losses, not the points for and against that the plays make.
- 2.62 (review Low): the takeover in game-night is by the league's owner, as the made-up league has one scorekeeper only; a second made-up scorekeeper would prove two people of that role hand a game over.
- 2.62 (review Low): demo-hidden-numbers matches hidden players only as "First L."; a full name would pass, and the statistics page's `?by=` and `?season=` views and the game's public snapshot answer are not read.
- 2.62 (review Low, decided): accessibility is checked once per kind of page for each person, not on every one of the 40 demo pages.
- 2.118 (review Low): the jump to the away team shows under 680 wide; that break is measured only at the four sizes.
- 2.118 (review Low): the panel read-only when the game is final is tried in unit tests only, not in a browser.

- 2.61 (last part): bad-wifi-test.mjs still logs 'reached the server' for a failed fetch (:301, :312); after hold's rebuild the screen is not redrawn nor the kept scoring saved until the next state (tracker-controller.ts about :1374); no unit test shows an add or play by somebody else is still caught when the device has its own adds (goes with step 2.242).

- 2.119: the 0026 trigger lets one update set status live and given_format together (no path does); an admin changing the format with the setting off is tested in core only; checklist B1 to B4 is nowhere in the spec (the form follows P7 §1's season-rule rows); a cancelled game is given the reason 'under way'; before the start the device compares only periods, lengths and clock mode with the server's format, not fouls and timeouts; the role matrix covers only a scheduled game for the three format commands.

- 2.148: a scorekeeper whose signal went before the first play reached the server still loses the game after two minutes with no question (scoring-session.ts:92, 'under way' is status live); end-tracked-game.ts:63 lets another account end a live game once the lease has lapsed, with no question (its comment calls the lapse rule deliberate under T-116: check); sessions open when 0027 runs start with heard_seq 0 (one needless 'Enter again'); kept session rows are deleted only when a person is erased; T-338 reloads needlessly after a refused add or duplicates; the browser test moves B's clock, not the server's; tracker-route-test failed once with no reason printed and passed when rerun.

- 2.177: the browser's double-tap check fails only with both protections out (the version check alone is proven by reopen-own-result.test.ts); correction rows cannot be counted from a browser (no page shows them); activity entries keep no reason (it is kept in game_corrections); no role has games.results without games.correct, so the own door for a forfeit is unreachable today (T-350).

- 2.125's confirming look, Lows: the R-14 tick's sentence says people of unknown age may be shown as adults for under-18s to both (admin-settings.ts:74; the code is the safe side); set-league-audience.test.ts:132 never checks the command succeeded; league-profile-test.mjs:346 has no before reading for noindex; no test checks the stored listing goes off; game snapshots keep adult-era names up to 2 s after who plays changes; the listing is stored and read nowhere until /find is built; S-96 must be read again when A-15's player pages are built; the stand-in's public pages keep the old name after a rename; game-format-panel.tsx:163 throws the start button away and draws it again when the read lands (a tap at that instant is lost).

- 2.229 leftovers: the put-back offer never expires on a box score corrected on purpose (one tap months later undoes the fix); the database does not check the shape of a kept sheet and no test checks the 4 MB and 16 KB limits refuse; a scoring session opened by mistake on a reopened game (lineups only) blocks the put back for good: one line in the spec; the mark sorts by created_at, the rule by at; the made-up world's listRoster still lists binned people so 'in the bin' never shows there; the browser test's wait for each page's own heading was not seen failing.

- 2.242's review, Lows: cannotTell stays true until the not-saved list is empty; the sentence 'A play is never counted twice' fails in one older case (storage fails to forget plays after a send was taken, then Enter again); a second tab's stored IDs count as this tab's own and nothing guards two tabs; T-338 still judges by counting (one extra load).

- 2.70 leftovers: T-370's gap (a changed client of another account with scoring permission can name the holder's play IDs and score alongside without the holder being asked) is step 2.244; at 600 plays the tablet lists 251 not saved until the send and then says 'saved 251' when 1 is new; three send passes is a chosen limit, not a proof; the five-minute suggestion has no browser test; the download is untried on iPhone Safari; the 'already has' filter is caught by one test only; the reload step of game-copy-test was not seen failing on the old code.

- 2.159 leftovers: a card under "Waiting for a score" that goes live stays there until reload; the snapshot and live channel still carry a corrected game's running score; a pre-2.229 correction row with no scores reads Live; the laptop layout holes; a live game with no points reads 0-0 on its page and VS on its cards; games with no time in a dated round read "{date}, time to be set"; the teams list's records have no line; a corrected overtime final loses "OT" on its cards; listPublicGames' isolation case never reaches the corrections query.

- 2.130 leftovers: there is no way to abandon a correction once opened (one left open before archiving stays open until an admin enters a result); a refused start loses what was typed (step 2.155); the import screen's "no current season" sentences do not link to the form; run-start-season.ts and run-season-change.ts want fuller unit tests; a genuinely damaged copy in an archived season still answers damaged (the file is read before any server check); the tracker says "cannot be scored now", not "archived".

- 2.241 leftovers: the server and keptForScoring do not read a season's own named list of statistics (record 070), which no command writes today; the transfer's check also reads plays already sent, so it is stricter than it needs to be; saving "Statistics kept" unchanged raises the season's version, so a second click from the same old page is told "changed since read".

- 2.246 leftovers: browser tests that type no date and the database store tests (the database's own clock) were not searched for a dependence on the hour.

- 2.243 leftovers: no browser test reaches the Profile time-zone sentence; the first-child sentence shows only when a yes was put back, not when only a saved "full names" was cleared; an adult league that had a child and an old yes before this step keeps both (made-up data only today; the lead checks the test copy in a session the founder started); the two-connection race wants a run on a real PostgreSQL.

- 2.155 part 2 leftovers: a refused grid form still carries what was typed in the address (a round name ends in history and logs; a reload drops it); the grid's one-time notice does not record which answer it belongs to, so a fresh notice lets an older address show its old words; a refusal is remembered for ten minutes, so retrying an unchanged form gets the old refusal even after its cause was fixed elsewhere; a jersey number a teammate already wears was not walked in a browser.

- 2.155 part 3: not walked in a browser: Profile's "Saved now" with scripts off; a short name refused by the server with scripts on (the browser's own checks stop it first).

- 2.69: the last-minutes sign at a period change, in overtime and with the clock set by hand into the window was checked by reading only; no read-only page shows the clock mode to a second device.

- 2.249: other browser tests that use the real clock and a game dated from now were not run between 00:00 and 03:00 league time; bad-wifi-visitors-test line 291 uses yesterday in UTC.

- 2.155 part 4: with scripts on a save leaves no #setting-… at the end of the address; done=saved remains in the schedule's and rounds' own tests (not converted forms).

- 2.65: a corrected play lands in the period and clock time the game ended in (a foul moved from Q1 counts toward the last period's team fouls and shows there in the play by play); a typo like 30 for 3 adds baskets only Undo takes back; game-states-test "take back, end, reopen, end, reopen" timed out once on GitHub where the twin passed (make its error print the whole message, which names the locator); a scorekeeper who cannot use the grid also sees the subtitle naming "Edit the box score"; the mercy notice waiting behind the Undo question is untested (no made-up game shows both).

- 2.123: the scoring screen's team-foul count has no small word saying what it covers (half, game, quarter): it did not fit on a phone beside a bonus badge within the scoreboard's fifth of the screen; and the game-format panel has no rule for team fouls when the periods change on the night.

- 2.155 part 5: the bin keeps one notice per person and league, so two tabs used at the same moment can show one tab the other's answer; a name ending in ! or ? reads with a full stop after it; no test makes restore_binned_person refuse with profile-taken in a browser.

- 2.245: the season settings' own sentence reads 'the last 1 minutes' for a 60-second stop clock; the browser test tracks no game in a season started with the team-fouls question left alone; any later change to the league-removal guard must start from migration 0030, not 0020.

- 2.247: the grid's 2-point column is headed with the raw key fg2 (statLabel has no words for it); nothing warns an admin before a grid save that changes a final game's winner; a basket the grid adds is not marked as a correction in the public play list; the import replay's player mapping does not name unscore.

- 2.248: the `runningLast` sentence says "last 1 minutes" for 60 seconds; in a mercy season "for the rest of the game" stops being true if the lead drops under the mercy line and climbs back; a stop-clock tap queued on a device that arrives inside the last minutes is refused and one tap after them puts it right.

- 2.155 part 6: the kit helper `answered` can be satisfied by an old answer still on screen; `game-rules-asked-test` about line 352 passes if a season started but its notice was lost; `scripts/shots.mjs` line 1759 still waits for `at=add-round` in the address; one notice per person and league (two tabs); a stale "left" answer keeps its old date; harmful-text never tries a refused game's place.

- 2.90: harmful-text's blind hand-posts can take destructive actions on data later steps need (give the team page a team of its own); `mercy-and-stop-clock-test` failed once in three on the machine at "phone-lying: Stop clock on" (the scoring screen's layout, from step 2.248); the paging test reads `?page=` only to two pages.

- 2.223: below the gate `myAccess` costs two more reads for a hidden league than a missing one; a tracker page opened before the release reads `unknown-game` as no answer; a refused scorer who reloads before "Save a copy" cannot reach the taps kept in storage until access returns; T-454 checks that a server action calls the gate, not when; the invitation read has no limit on tries (43-character tokens); `markingOnAnswer` in `open-tracker-game.ts` drops the server's `loadRosters`; the browser step swaps a stranger's cookie in instead of truly removing the scorer.

- 2.225 leftovers: making SESSION_SECRET required later changes every public player key once; within one game a hidden player keeps their key; the scan's ?\_rsc fetches are redirected, so data sent on client-side navigation is not read by it; a player's own public address is not served yet and must not be keyed by the person's id when it is (T-81).

- 2.227 leftovers: run-publish.ts answers illegal-transition before not-allowed; opening the Admins page at one program's scope (core already accepts it) is a later step, the founder's to ask for; no staff games read carries a game's place; bot-check-box-test failed once in a chunk and passed alone (flaky).

- 2.238 leftovers: a listed table's columns, constraints and foreign keys are not compared; a copy table without a league column in the pgboss schema is not seen until step 2.112; triggers outside the migrations' schemas are not read; an inheritance child of a league table in a schema no migration made passes once its own fence is on and forced; a function no migration made in the migrations' schemas is not refused unless something reaches it; account_for_sign_in links an unlinked account by email for any session of the website's login; take_jobs can be called by the website's login; sign_in.users is not a league table and its fence is not watched; the partitioned-swap sentence says "drop table".

- 2.226 leftovers: Show as beside the recorded name on Admin → Teams, People and the bin comes with step 2.146; a stored roster made before the step keeps recorded names until that game's waiting taps are saved (T-484's exception); a device with no signal keeps a name until signal is back; a read-only scoring page asks for rosters only when shown again or back online; the scorer's activity was not searched for surnames; a final game with a tap set aside keeping its kept page is proved by unit tests only; player tiles show the short name (Ned H.) even with the setting on.

- 2.253: standings.list_adjustments stays refused in a read-only league until the standings forms are hidden there; game-states-test timed out once on GitHub (also on the build branch at 5eab52f).

- 2.234: a held sign-up asks recovery for a made-up address where a no-account sign-up asks magiclink (same round trips); sign_in.codes rows are never swept; 17 database-port tests depend on the order of tests in their own file.

- 2.146: rows 24 and 27 (the wider R-28 scan, the two T-81 scans with dates) not built: a step of their own; a walk-up restored from the bin is no longer a walk-up; the scorer's screens are not given the walk-up mark (with the league's yes and 'scorekeepers see full names' off, a scorer sees a walk-up in full).

- 2.133: the Delete page's form for an account with no password (its own path through the password-again screen) is not shown in the browser test.
- 2.133: a second open Delete form, after the league is deleted by the first, gets a 404 frame rather than a plain "already deleted" word.
- 2.133: a comment in the Delete area sits above the wrong function (the review's misplaced comment).

- 2.133: a job handed to pg-boss before a league's deletion and run (doing nothing) during it may keep its row `handed_over`, so a restore does not queue that piece again; check how the row ends after the deleted-league wrap returns done (close helper's distrust). Also for 2.255: client code (format-client.ts, upload-copy-form.tsx) imports leagueApiUrl from the whole of @srleagues/core, so every new core command grows the shared chunk every public page loads; 2.133 raised the parked ceilings by T-548 (314 to 317 KB, the invitation page 315 to 318 KB).
- 2.208 part 2 (review): the isolation door's grant of `app_user` to the owner and its `harness_clock` schema are removed only when a door file closes, so a crash keeps them until the next door file closes or `stop`, and two door runs at once on one server take them from each other (failures, never passes).
- 2.208 part 2 (review): the door holds only the triggers on `public` tables; the one trigger in `platform` stays on through the door, though PGlite holds it.
- 2.208 part 2 (review): the door's `enable trigger user` would turn back on, until the rollback, a trigger that was off on purpose or was ENABLE ALWAYS or REPLICA (none is today), and a trigger stays off only if an arrange commits and then throws.
- 2.208 part 2 (review): the harness test that checks it catches a case that commits is one of the three skipped through the door (T-686), so that detector is proven on PGlite only, not on real PostgreSQL.
- 2.210: the app's login password was typed in the SQL editor (fixed in the page: `\password app_login` in psql; the dashboard's password reset covers only `postgres`); `rolesStatements` in `scripts/rehearse-restore-rules.mjs` and the page's step 3 are two copies of the role statements no test ties together; a waiting job coming back, `sign_in.*` rows and `kept_emails` rows are not yet shown (empty in the rehearsal; T-671 says so now); `--folder` of check:real-database follows a link inside `.local` (the addresses are still checked).

- 2.209 part 2 (confirming look, 2026-11-29): a pg-boss job that started and then hangs is not counted as waiting, so `/api/v1/health/everything` stays `ok` while it hangs (`packages/database/src/queue/pg-boss-waiting.ts:26`).
- 2.209 part 2 (confirming look, 2026-11-29): after a switch back to the table queue, jobs pg-boss still holds are not counted (the table queue's `waitingOfItsOwn` is 0, `packages/database/src/queue/table-queue.ts:80`).
- 2.209 part 2 (confirming look, 2026-11-29): a beat write that hangs on a dead link may keep its pool connection, since `statement_timeout` does not free a dead TCP connection (`apps/worker/src/database-beat.ts`).

- 2.250 review (Low): the engine's move-score and score do not check that the receiving player plays for the basket's team (only the correction path's playerNotOnTeam guards it); an older tracker bundle shows 'undefined' for a move-score row until reload.
- 2.138 (fix round, 2026-11-30): season rules that cannot be read give no roster limits and no lock, silently (`packages/core/src/modules/teams/roster-rules.ts`, `rosterRulesOf`); the screen should say so.
- 2.252 review (Low): a mercy basket scored between the scorer's On and Off inside the last minutes gives no mercy switch (the clock already runs), so overtime keeps the stop clock; as before 2.252 (`packages/sports/src/basketball/live.ts` `mercySwitch`).
- 2.252 review (Low): a plain Off made after a window-only Off and the clock set out of the window still shows the step-2.248 "rest of the game" sentence (`apps/web/src/features/tracker/clock-mode.ts` `lastMinutesStop`).
- 2.252 review (Low): a window-only Off undone, the clock set out of the window, then redone, does nothing until the clock is back inside the window.
- 2.252 review (Low): the step-2.248 sentence on the scoring screen (its condition, dismissal and layout) is now only unit-tested.
- 2.104 browser review (Low): the "Reconnecting" line is small grey text inside the scoreboard, easy to miss beside "LIVE" and the running clock.
- 2.104 browser review (Low): live rows say "Hawks scored 3"; once final, the newest row is redrawn as "#3 Max Hawkins scored 2 for Hawks" while older rows stay short.
- 2.104 browser review (Low): "Show newer plays →" sits above a live play-by-play whose top row is already the newest; at phone width the timeouts line wraps mid-phrase ("Bears 2 full, 0 / short").
- 2.104 review (Low): a stale comment in `apps/web/src/server/publish-plays.test.ts:38`; the staff's signed-in play-by-play does not follow live messages (they carry the visitors' view): needs its own signed-in live read.
- 2.170 review (Low): the short-name rule's words do not mention core's 60-character cap (`packages/site/src/messages/en/admin-teams.ts:37`); with scripts off, "Add team" with a color picked and nothing else touched still gets no color (`list-form.tsx:486-512`).
- 2.131 reviews (Low): the player's games table is cramped at phone width (the Game cell wraps to three lines, the result mid-score); a staff-only team's coach gets no link to their player from the statistics page (built for the public viewer); four reads per season on the player's page; the season heading repeats the team name; two-row tables still offer "Sort by".
- 2.131 third fix (Low): the player page names a player by the first shown team of their newest season while a table row uses its own team; a player on two teams with different name settings could get a link to a page that refuses them (no made-up league has the case; untested).
- 2.222 fix round (Low): an older three-team flip survives a newer flip for two of its teams and counts again if exactly the three are level again, possibly ordering the two against the newer flip; a level group's note for played teams does not name the unplayed team in the same flip.
- 2.233 (Low): in a reopened marked game the scoring screen offers no stand-in to pick; a marked game "marked not started" holds no stand-ins, so the other side cannot be recorded (players added at the table or a paper box score are the way out); the transfer does not yet compare the other side's totals with the tracker's; on the marked side a person added at the table and later taken off loses their own line (counts stay in the Total); the public statistics read loads every marked game's whole saved state.

- 2.233 leftover: the scoring screen offers no stand-in to pick in a reopened tracker game (its roster read lists people only).
- 2.186 (Low): a tied "Save final score" on the games list reads the whole box score sheet (roster, lines, names) only to learn whether the season allows ties; a small rules read would do.
- 2.186 (Low): `PlayersPoints` re-adds its form listener on every render (`useEffect` on the whole props object, as `ScoreCheck` did); depend on the score field, the players and a stable key.
- 2.186 (Low): a mix of digit scripts in one box ("٣0３" reads as 303) is accepted; other scripts than the five read (Eastern Arabic, Persian, Devanagari, Bengali, full-width) are refused by name.
- 2.186 (Low): the box score's done test opens the grid by its own address (`openBoxScore`), not from the admin's home.
- 2.139 review (Low): a word typed only in the singular makes its plural with "s" ("Classs", "Matchs", "Boxs"); say beside the Words boxes that the plural can be typed, or add "es" after s, x, z, ch, sh.
- 2.139 review (Low): a sentence with "a" before a league word reads wrong for a vowel ("a Elder", "Add a Age group"; `en/account.ts`, `en/admin-divisions.ts`); rewrite those few so they need no article.
- 2.139 review (Low): the Words boxes refuse the zero-width non-joiner, so a Persian word that needs U+200C cannot be typed; allow U+200C and U+200D inside a word only (`packages/contracts/src/league-wording.ts`).
- 2.139 review (Low): the made-up fixtures file names each round "Round n" (`simulate-league-plan.ts`) and the transfer report says "Division" (`source-transfer-words.ts`); neither is a page message; settle both with the Faraj transfer (2.79).
- 2.139 review (Low): the platform's own pages (`/my`) name a person's role in each league in our words ("Captain"), not that league's; say so in the spec or word each row with its league's words.
- 2.139 review (Low): nothing refuses a message with a league word worded once at module load (it would keep one league's words for all); extend `league-words-typed.test.ts` or the structure check to refuse a top-level `t()` of such a message.
- 2.139 look (Low): inside `'use cache'` or `unstable_cache` the league's words come back as ours silently (`apps/web/src/server/messages.ts`); none used today; refuse such a use of `t` or pass the words in.
- 2.139 look (Low): a request that reads league A, then B, then A again keeps B's words (`league-site.ts`); no request does this today.
- 2.139 look (Low): with two Next.js versions installed the request store would be missed silently; only one is installed.
- 2.230 review (Low): `leagues.start_season` holds every rostered person `FOR SHARE` for the whole copy (`copy-season-setup.ts`), so `update_person` and the tracker renaming a player at the table wait until the season is started; against a batch renaming two of them it can deadlock, which the deadlock net retries (T-782); say it in T-780 if the copy ever grows long.
- 2.230 confirming look (Low): a rename at the scorer's table that waits behind a hold of that person keeps the game lock meanwhile, so that game's other saves queue behind it (plays, scores and public reads do not); short for a roster save, as long as the copy for a season start.
- 2.230 confirming look (Low): `bin-store.ts` `lockTeamDivisionShared` reads the team's division, then holds it (two reads apart); safe while a team in the bin cannot be moved, and `restore_team` reads again after the hold. A later "move a binned team" must hold first.
- 2.164: the staff redraw of the statistics (`staff-numbers-endpoint.ts`) passes no team links, so a signed-in coach sees team names as plain text after the redraw: pass `teamHref` as the public page does
- 2.164 review (Low): `TableEdge` measures left and right only, so on a right-to-left page nothing is ever marked cut (no harm, no help): pick the end edge from the box's `direction`.
- 2.164 review (Low): `TableEdge` sits in the league layout and measures every cell of every table on any change in `body` (forced layout, often on a live game page): run only where a `.ui-table-wrap` overflows, batched in one animation frame.
- 2.164 review (Low): on a phone the players' table folds the team column and shows the team's name small under the player as plain text, not a link (`sortable-stats-table.tsx`).
- 2.164 review (Low): `one-meaning-short-words.test.ts` reads only message pairs: a short word with no `Full`/`.short` partner, or a full name built in code, escapes it (none today).
- 2.164 review (Low): the scoreboard's sides are not links (a top line of links instead, T-793), which S-211 should say for a product reader; one key line serves both box scores (`game-content.tsx`, from `tables[0]`).
- 2.164 review (Low): a game outside the public schedule (`listed` undefined) links its teams to the current season's pages, whatever season the game is in (`game-page.tsx`).
- 2.165 review (Low): on the night clocks go back, two games an hour apart read the same ("Sun, Nov 1, 1:30 AM" in Chicago) and the zone line names no offset; say "(CDT)"/"(CST)" beside a time on that night.
- 2.165 review (Low): a time typed into the grid inside the spring gap (02:30 on 2027-03-14, Chicago) is saved as another hour (`insert-published-games.ts`, `at time zone`) and read back as "3:30 AM" with no word; refuse a time in the gap.
- 2.165 review (Low): a league zone `Etc/GMT+5` reads "GMT-05:00 (GMT+5)" (an `Etc/` name has its sign reversed); write an `Etc/` zone like a zone with no city.
- 2.165 fix (Low): a league that saves `Asia/Kolkata` is stored as `Asia/Calcutta` (the zone's old name, as the runtime gives it back), so its zone line reads "India Standard Time (Calcutta)"; keep the name the admin typed, or name the city from the current name.
- 2.260 review (Low): `apps/web/src/server/local-source-export.ts` repeats `scripts/transfer-source-export.mjs`'s file reading and size limits line for line; two copies of the reader's input to keep equal, share one.
- 2.260 review (Low): `tests/make-league-ask.test.mjs` skips where util-linux `script` is missing (macOS, Windows), and its closed-input case waits `sleep 4` before Ctrl+D; on a slow runner the Ctrl+D may land before the question (handled, same sentence).
- 2.260 review (Low): `npm run league:make` stops with exit code 130 at a closed input (`scripts/make-league.mjs`), the Ctrl+C code, not the usual meaning of end of input (stated in T-813).
- 2.259 review (Low, L4): a source transfer's first week with no day takes the season's last day (`plan-source-transfer.ts`, `dayWorkedOut`); try the nearest later dated week minus seven days first, and check a worked-out day against the season's end and today.
- 2.259 review (Low, L5): the league's own export (`list-export-games.ts`) carries neither `games.day_not_recorded` nor a forfeit's old score, so both notes are lost on a round trip; add them.
- 2.259 review (Low, L2 aside): `find-game-transfer-notes.ts` reads without `deleted_at is null` (harmless today: read only for a game already found); add it.
- 2.134 review (Low): a very long league or team name is not shortened in a tab title or a link preview (preview cards cut it themselves); shorten past about 60 characters with an ellipsis.

- 2.134 look (Low): a signed-out visitor's /score/<id> and /upload redirects still carry a titled preview (fixed words, nothing leaks); return our site's name unless the viewer may score
- 2.261 review (Low): a round's heading on the schedule counts games with no day without naming them, and names a postponed game's old day among its days ("on Sun, Nov 29 and Wed, Dec 2"); say the undated games apart and leave a postponed game's old day out.

- 2.164: on the home page the standings column still ends about one key line below the games beside it (web-exit-test measures to the last table)

- 2.268: the transfer's dry run and report could say per season what kept it from being complete (review Lows)

- 2.272: a white or pale team in a light design gets a gray bar (readable, but it no longer looks like the team); the game page's play rows now share the fitted colors with no test of their own

- 2.274 (review L2): a removed logo, or a league made private, stays in shared caches up to a year; say so beside T-836 so nobody promises "Remove logo" takes it off the internet

- 2.274 (review L3): the purge's logo delete repeats its read; delete by the read's team ids instead

- 2.274 (review L4): the 2 MB form answer reads only the declared length and answers every address with HTML; mind it for any future multipart API

- 2.274 (review L5): with scripts on, the hint's "SVG" and the refusal now agree; a no-script page could also hide JPEG and SVG from the hint

- 2.274 (review L6): logos are read on every league page and again by some pages; fold into the page's own read later
- 2.273: played games from a league transferred BEFORE 2.273 keep no round (publishing refuses to move a played game); a fresh transfer is right; only practice copies are affected

- 2.74 (review L1): the generator's fairness report shows dates as stored ("plays twice on 2027-01-10"), not in the league's date format (`generate-panel.tsx`).
- 2.74 (review L2): a typing slip in a skip date or a team's date is caught only when the job runs (`invalid-date` failure), not when "Generate" is pressed; one extra round trip.
- 2.74 (review L3): courts are checked only when the request is kept; a venue put in the bin before the job runs still gets games.
- 2.74 (review L4): the report's "plays on {date}, a date it cannot play" tells part of a team's requests; harmless while only editors see the panel, to change if readers ever see the report.
- 2.275: in a mixed round whose dated games have no day, the heading falls back to the round's own date, which may itself be worked out (only after an admin's later edits; the transfer never makes one)

- 2.275: an empty round's heading still reads "0 games" (rounds with no shown games are presumably not drawn; not checked)
- 2.267 (review Low 2): "This season is read-only" and "the rules were upgraded" show only in the Season section; Game rules, Standings and the season's Scoring show their parts without them.
- 2.267 (review Low 3): a Profile save (contact, who plays) comes back to `#profile`, the League name row; its "Saved" is on its own row lower down, so the address points at the wrong row.
- 2.267 (review Low 4): in an adult league the player-pages row says "On" for `byAudience`, though a player shown as a child has no page (S-199); a word such as "Adults" would be exact.
- 2.267 (review Low 5): `docs/design/mocks/pictures/settings-rows-*.png` were drawn before S-242 and still show the long sentences and cut values; redraw them.

- 2.267: with scripts on, a settings save returns to its section by a full page load, not a smooth in-page move (works; review whether Next can prefetch the section).
- 2.266: while a notice is in the pad on an upright phone there is no "?" at all, so the help cannot be reached until the notice goes (as the old hint was replaced)

- 2.266: tablet upright, before the first play, the "?" and the opened help sit in the right-hand column with nothing to their left

- 2.274: in one run of bot-check-box-test, the e-mail typed was not kept when the form went as with scripts off (clicked before the page's scripts loaded): check the no-script path keeps it.
- 2.265: T-844 leaves a final-score game's Recording at "live" after it is reopened or marked not started, so its main button becomes "Live" (as hand entry already does); worth a line in S-245 (review L1)
- 2.265: two scoring buttons at 390 px wrap with a gap in the card's foot and sit in a `<p>` on the game page; checked by width and 44 px only, no picture looked at (review L2)
- 2.265: the scorekeeper's list shows the upload link on a past-day game never scored live; harmless, nothing on the device to upload (review L3)
- 2.265: Games' "Live" is not gated on `scorable`, so a reader who may not score, or an archived season's game, sees it and the tracker refuses (as before the lane) (review L4)
- 2.263: a league made before shows "Now: set for this league." for "Games needed to be ranked" though nobody saved it (migration 0048's row, S-248); a word such as "kept from before" would be truer (review L1)
- 2.263: the database seed (`seed-season-under-way.ts`) still saves 1, so no seeded league proves the 0 start through a real one-game ranking; only the stand-in walk does (review L2)
- 2.263: the plan line and DECISIONS' S-63 row still say "starts at 0 for a new season"; S-248 makes it a new league (the lead corrects DECISIONS at landing) (review L3)
- 2.269: the divisions screen saved twice (browser back, Next again) refuses the whole save on "Conference 1" taken, so the admin must Skip; with 0 divisions and no teams it still makes a season for an empty league and clears a kept team count (review L8)
- 2.269: the set-up's tests: no web case of a full admin (not owner), nor of an empty league that skips the type screen and reaches "Starting settings" (it shows the preset's rules though no season holds them); the read-only "Kind of league" page is checked by no test (review L9, fix 2)

- 2.74: the job's re-read of played games before saving is a second read in the same transaction, not a lock; a game going live in between is still possible (narrow)
- 2.137: a signed email-service callback replayed inside its five minutes is accepted again (no store of `webhook-id`); harmless while every move only goes forward, a test should pin that (review L3)
- 2.137: a `whsec_` callback secret too short (13 bytes decoded) passes the config's length check and stops the web app at start-up; check the decoded length in the config schema (review L4)
- 2.137: the email callback's 64 KB cap is checked after the whole body is read (`email-status.ts`); with no `content-length` an unsigned caller can send any size: read `request.body` by chunks and stop at 64 KB (look L1)
- 2.137: an erased account's delivery rows keep the email service's message id, by which the service's own record still gives the address; say so with the service's retention in the privacy record, or delete the service's record at erasure (look L2)
- 2.137: the SQL address key trims spaces only (`btrim` in 0049) and `emailAddressKey` trims all white space; harmless while stored addresses have none, a test should pin that the two agree (look L3)
- 2.137: a signed callback for a delivery we will never know answers 503 for as long as the service retries; answer 200 once its own timestamp is a few minutes old (`email-status.ts`, look L4)

- 2.269: the read-only Kind of league page of an archived or suspended league has no test
- 2.232: a team with only people who left says "No roster is listed for this team." above "Left the team", and its card says "Roster"; true but reads oddly (review L1)
- 2.232: a game whose start passed with no score keeps a season "under way" for good, so one forgotten score keeps every team's coming games first (review L2)
- 2.232: at 390 the team cards show no way word, so "Roster"/"Games" is seen only from a tablet up (review L3)
- 2.232: `list-public-rosters.ts` repeats `list-public-roster.ts`'s query (kept apart for the fence check); a change to one must be made to the other (review L4)
- 2.129: one saved notice per person (`saved-notice.ts`): a search in one tab erases a "Saved" notice another tab has not drawn yet; key the store by holder and screen (review L5)

- 2.262's check: a straight quote of 12+ letters passes when it is any part of a longer message; tighten to whole messages or a marked part.

- 2.277: the mock shows one Skip beside Next; ours shows 'Skip the set-up' on its own line under it.
- 2.271: `league:structure` and `transfer:tracker` do not load `.env` (`package.json`), so the hosted guard's "address kept in .env" check is idle for them; the project-reference check still holds (review L2)
- 2.271: "never unattended" for the hosted terminal runs rests on `stdin.isTTY`, CI unset and the logins typed by hand; a session given a pseudo-terminal and the logins is stopped by rule only (review L4)

- 2.271: no command yet writes the made-up Larkvale tracker backup into the founder's own folder (run 2 step 4 is skipped); league:make has no --kind; the S-237 'keeps statistics' switch is not built; insideFolder does not follow links; the page's 'Skip this question' can now be straight-quoted (2.277 landed).
- 2.169 (review L1): "Leaders appear once players have played 3 games." counts games played; a player who played 3 games in which the statistic was not recorded still has no board, and the page then says "No leaders yet." (true, but the promise was early). Count recorded games if a league records statistics only some nights.
- 2.169 (review L2): a completed season with nobody at the minimum says "No leaders yet."; "No leaders this season." would read better.
- 2.169 (review L3): the home page's leaders section holding only the wait sentence is not looked at in a browser at 390 wide (an `EmptyPanel` in a `Section`, as elsewhere).
- 2.169 (review L4): `PublicSeason.completed` is optional so that test fakes need no change; both ports set it, and an absent value reads as a season still being played.
- 2.277 (the founder's window's walk, 2026-12-01): on Starting settings the Clock row's value is a whole sentence that wraps to three lines ("Stop clock: it stops by itself when a foul is recorded"); the row wants two words ("Stop clock"), the sentence belongs on the row's own page.

- 2.137 second look Lows (relayed by the fourteenth lead): L5 forget_former_email_key takes any address (0049:195-231), tighter inside change_own_email; L6 the invitation job reads without a lock, an erasure can leave a key (job reads `for share`, erase_account touches invitations first); L7 two keys of a former address outlive T-875 (a cancelled pending invitation's; a block after erasure); L8 0049:220 and 0049:524 update email_deliveries in different orders, change of email not behind onceMoreOnDeadlock; L9 startup.test.ts:988-991 swallows startWebApp failures, an alarm that throws stops start-up (startup.ts:273); L10 forget_former_email_key reads every account, no index.

- From 2.129 part 2 (2026-12-01): the home reads up to 100 full people rows to count walk-ups (only for roles that may see ages); Recent activity skips the bin read, so a line about something in the bin reads differently from the log page; a league name wrapping to two lines at 1280x800 not measured; touch tablets keep 44px menu rows but no test emulates one; the grid arrow '3›' was not found on today's schedule grid.

- From 2.71's confirming look (2026-12-01, Lows): two possible deadlocks never run on real Postgres (a no-review batch's 0015 season advisory lock then walk-up E, against an admin's Confirm holding E and waiting for that lock; the bin's id-ordered game locks against one-statement updates of many games in delete-rounds.ts and bin-published-games.ts); the bin puts the person in the bin without lockRowToBin (T-780), as the table's take-off of 2.118 does; only the added-at game's status is checked, not the team's other live games; a name is silently not saved for a person already in the bin; L2 and L4 of the Opus review in the lane note's Fix 1.

- From 2.63 review part 1b (2026-12-01, Low): the set-up's "About how many teams" (hint "For building the schedule") is kept as `plannedTeamCount` but nothing reads it; say on the schedule builder "You planned about 12 teams; 3 are entered" with a link to Teams, or change the hint to say it is only noted.
- From 2.63 review part 1b (2026-12-01, Low): the fixture import's 31 problem lines are English sentences in `packages/core/src/modules/imports/read-fixtures.ts` (one speaks as "I"), not in the message files (T-187); return a code and its values and word them under `packages/site/src/messages/en/`.
- From 2.278's confirming look (2026-12-01, Lows): L3 publish-schedule.ts updates moved games one at a time, then bins, then clears rounds: across statements not in id order, so a move of game 9 then game 2 against the bin's id-ordered lock can still deadlock (one side fails, pressing again works); fix: one id-ordered `for no key update` over every game the publication touches before the first write.
- 2.278 L6: two clocks: a session's `since` is the web server's (insert-scoring-session.ts), the setting's last save is the database's `updated_at`; seconds of difference can move a session across the S-262 switch. Note only.
- 2.278 L7: the bin's `lockRowToBin` (remove-table-player.ts) now holds a person with a profile too; `erase_account` holds its leagues then clears profiles: a cycle only if a waiting walk-up is linked to the owner's profile as the owner erases, which no screen does today. Note only.
- 2.278 L8: a phone that loaded rosters before a bin and opens its session after it names a player who is gone; those taps are refused (the bin's session read is not locked against a new session). Note only.
- 2.216 L2 (2026-12-02, Low): `list-player-season-totals.ts` (public statistics, one row a player of a season) and `list-open-invitations.ts` (unaccepted invitations stay forever) are honest but reach thousands for an association; page them when the association arrives (T8 §2). The same for `list-public-games.ts` (one season's games on the public schedule, drawn whole).
- 2.216 L3 (2026-12-02, Low): T-907 judges `packages/database/src/queries/` only; `sign-in/live-sessions-of.ts`, `sign-in/guess-counts.ts` and `sign-in/count-code-request.ts` read lists with no limit or reason (each per account or address, small); add `packages/database/src/sign-in/` to `boundedListFolders` with three reasons.
- 2.216 L4 (2026-12-02, Low): T-907 lets a `.limit(` anywhere in the statement pass it, a subquery's included, and one `// Bounded:` line covers every read of a `Promise.all` array; no case today; judge the outermost chain.

- 2.219 (look 4 Lows): a program admin re-adding a staff team uncontinued starts shown (T-889 accepts); the switch shows the row's value, not the lineage's; no activity line for lineage rows changed by a continued add or a restore; create-team's lineage write has no per-team check.
- 2.237: standings and player totals could write only the rows that changed (patch idea measured at 300 and 600 games; needs isolation cases for its two selects)
- 2.237 fix 1 (review Lows): (L1) a draft keeps every move even when a later one of the same game supersedes it, so two or three full re-sorts of a 600-game season plus the import near 700 kB; drop an earlier `move-game` of the same game with nothing between that depends on it. (L3) the request key of a grid form keeps only the first `moveGame`, so two posts of one page with the same first game but other ticks are answered as one; join every `moveGame` into the key. (L4) an import refused for one of its rounds (over 1000 rounds, a date out of range) says "One of the games could not be added"; give it a round reason. (L7) round names alike in their first 120 characters become one round, and two existing rounds of one name take the first silently. (L8) applying and undoing a fixtures import rebuild the draft as `{ version: 1, changes }`, dropping a waiting generator request (T-847); spread the document as `editDraft` does. (L9) the schedule page with 300 games lists every game twice (grid and "Move several games"), not measured; `page-size-budget` runs on the demo only.
- 2.63 review 2 (L3): erasing a person (`people.erase_person`, `empty_person_in_place`) rewrites their invitations to `@erased.invalid` but keeps `email_deliveries.address_key` beside them (only `erase_account` clears it); clear it for the rewritten invitations in a new migration, tested beside the erasure tests.
- 2.63 confirming look (L2, T-719): `revoke-grant.ts` reads what is left without the account-then-league locks of `leave-league.ts`, so two admins removing a person's two scoring roles at once, or an assignment in the same instant, can leave a removed scorer named on the games list (every later tap is still refused); take those locks in T-719's order, with a race case that proves both sides met.
- 2.63 confirming look (L5): the scoring screen counts a redraw as the scorer's own by time (`waiting > 0` or the last own change's game, `scoring-screen.tsx`, `moved-tiles.ts`), so a real sync landing while a tap or "Enter again" is written is taken for own and the moved-tile guard stays off; mark own changes by the command ids `mark` made, and count a redraw as own only when every play added since the last drawing is one of them.

- 2.216: find-activity-targets' d. and v. league filters have no failing isolation case; add the two cases.
- 2.279 (review L1): a player the device's rosters do not yet know is drawn last on the court with no number, then moves to their number's place when the roster arrives; say so in P7 §5.2 / T-909, or carry the number in the play that added them.
- 2.279 (review L3): the browser case reads the court in number order only at tip-off; after the substitution step and after Undo, read the court again (and tell 00 from 0, not by `Number`).
- 2.279 (review L4): `scoring-clock-steps.mjs` `floor(c, side, nth)` and `.first()` court tiles in `scoring-screen-test.mjs` pick by place; pick by `[data-player="<id>"]` when next touched.
- 2.144 fix 1 (review L7): `fixture-import-test`'s template step uploads the filled-in template and stops at the preview: it never adds the games, checks the draft count or undoes the import, and checks no warning list; finish it as the first step does.

- 2.144: '61-602OT' is refused only by the 999 limit, and '61-6 1 OT' in one column reads as 61-6 with one overtime (both seen in the preview).
- 2.136 part 1 (review L1): our staff's free-text reason is kept a year past the league and the account; the future staff tool's prompt must say never to type a name or email (or refuse an `@`), T-910.
- 2.136 part 1 (review L2): `TRUNCATE` on `platform.security_log` is not refused (only row updates and deletes are); add a `before truncate` trigger in a later migration.
- 2.136 part 1 (review L6): a league in the bin cannot have its name taken back (`league-not-found`); today we wait for the purge or a restore. Fix 1: `platform.withheld_short_names` rows outlive a purged league (a plain id, never reused).
- 2.136 part 1 (look L1): a taken-back name is kept from its one league only, so the owner can take it with another league of theirs; before sign-up makes leagues, the 0051 trigger must also refuse a name withheld from any league with the same `owner_account_id` (S-269).
- 2.183 fix 1 (review L6): on the public schedule a round with no date of its own is never "current", even when its games are this week (`placeRounds` puts undated rounds last, S-61); place such a round by its first game day and say so in S-61.

- 2.167: a test that Erase this person still works in a locked league (the browser test cannot pass the password step with the token sign-in; a unit case on erasePersonAction would do)

- 2.172: resetPickers has no unit test; the menu's tap-to-close not tried on a real iPhone

- 2.173: dragging tried in Chromium only (Safari, Firefox, a real trackpad not tried)

- 2.171: Player pages shows two Now: lines; Home to Admin home left (many tests find the word)

- game-states-test (flaky, 2026-12-02): "a tracked game on the scoring screen: take back, end, reopen, end, reopen" timed out on GitHub 3 times (2.285 lane twice, build branch at 07df75f), passed 6 of 6 locally before and after 2.285. Make the test name which wait timed out (wrap each wait with a name), then find the cause.

- 2.297: the shared frame holds only while leagueView(league,'admin') and staffViewOfAddress() give the same JSON; only needs-result-test's limit would see a drift.

- 2.296: before groups are answered the preview's 'The file names N people' counts each same-named group as one (review L1); people imports failed before 2.296 show no reason (L2); the web discard tells the kinds apart by trying two reads (L3).

- 2.283: who reaches the sponsors panel without league.settings is not confirmed (look L11); the look's Lows 6, 8, 9, 10 are in the lane note; awards still drop rows of a season the export does not hold.

- 2.298: a people-upload page open from before 2.298 posts the old discard and gets 'not found' until reloaded; 2.296's L2 (old failed people imports show no reason) left.

- 2.190: the picture run's admin-schedule-add-round-refused lands on #add-round, not at=add-round (seen outside the step).

- 2.190: scripts/shots.mjs cannot score its games ('This season does not keep turnovers'), so box-score pictures are not taken.
- Lane 2.286 review L2: a source export folder file not ending in `.json` is neither counted nor named; name it as an unknown file and stop "Nothing else was left behind."
- Lane 2.286 review L4: the forfeit-numbers refusal names games "home v away" with no season; add the season's name.
- Lane 2.286 review L5: the terminal question lists "0 to 0" ruled forfeits with no lines; use the plan's `ruledForfeit` games.

- 2.307: `pages_draft` has no role gate in the database; 2.308's save command needs its row in `role-matrix.test.ts` and its archived-season row.

- 2.307: no case sets a draft unlike the release and shows `findPublishedPages` returns the release; add one before 2.308 writes drafts.

- 2.307: `no-import-cycle.test.ts` misses `import('...')`, `import '...'` and imports through `server/` and `app/`.

- 2.309: placeStartingPages compares pages with plain JSON.stringify; the database reorders keys, so a transfer re-run reports kept-yours instead of already (sort keys, as 2.311 does)

- 2.314: the contrast refusal is only in the web action (T-961); a design saved another way is not checked; no preview sizes, drag, history; no boxes for spacing, backdrop, logo — the contrast refusal is core's now: done in 2.322 (T-970); the rest stays

- 2.317: where an undated award-only week sorts on the schedule page is not checked; two non-current undated seasons still sort by name (2.316) — done in 2.322

- 2.88: other browser tests still use only the hand-written accessibility checks; moderate and minor axe findings not looked at

- 2.235: inline styles stay allowed (T-984: the design's style block; close by serving the design as a stylesheet); meter refresh cannot be stopped by a policy; no report address (T-985); Turnstile and the real Google round trip not tried on a host

- 2.197: the live view has no foul-limit mark (its one mark slot is On the floor); the focus scroll of table-edge applies to every table (standings too), not reviewed beyond the browser tests

- 2.251: old kept answers are swept only by the league's next save or its purge (a cross-league sweep needs a staff path); the two copies were tried without a proxy in front and not on a hosted database

- with scripts off a coach needs three taps to reach their team and /account has no My team (2.176 part 1); the game page's size budget is parked at 205 KB until 2027-03-01

- 2.244: an account that may score can still claim plays another account uploaded, between the upload and the next scoring-screen play (T-990)

- 2.325: with scripts off a sign-out is sent before the Players drafts are forgotten (they go at the next scripted sign-out); a moved foul replayed from the event log lands in the final period

- 2.176 part 2: a future loading.tsx or Suspense around a league page could make the refusal's one reload loop; a failed account-menu read shows 'You are signed out.' to a signed-in person

- 2.176: a person with no name already on a league page who follows an in-app link with scripts on, or gets a copy from a shared cache, is not sent to the name screen (the proxy is skipped); the account read after the page could cover both.

- 2.82: no command writes a made-up tracker backup to a folder, so the founder cannot practise transfer:tracker itself; bad-wifi-visitors-test ran over its 119 s once on GitHub (passed on the next commit).

- Edit site: a link followed in the middle of a run of quick presses may get the next press refused (2.339's note).

- The made-up Still Waters season's rules do not parse ({ version: 1 }) and so draw every standings column: a test of a new league's default columns does not see the default (2.331's note).

- Reopened tracked game: a kept team's real roster member who later goes to the bin returns on the scoring screen as a Player n tile (no name; same league and team); each rosters refresh reads the whole saved game even with no kept side (2.342 review).

- 2.341 review Lows: endOfPeriod after back-and-forth periods; a clock set after a correction restamps; playTimeKey lives in core, not contracts; a clock set back mid-period now lists plays by game time; a live game's pushed recent plays are put on top by the browser, not reordered.

- 2.344: the use-end-game hook is not rendered in any test (its wiring to keepAskingReopen read only); the database seed has no second scorekeeper, so game night is proved on the stand-in only.

- 2.307 (left by 2.345): the team page reads the team twice (title and page); a document with an unknown top-level key or another version still falls back whole; the 2.190 pictures (right-to-left box score, pencil) were never taken.

- 2.347: on a home with no banner the live games use the banner's home-live style inside a plain column, never looked at on a phone; a banner after other blocks draws the live games below them.

- 2.343: the final panel still holds the tab lock; review Lows 3, 4, 7 (a same-tab re-run's brief wait, leaving during the opening, a single unsure tap refused by a batch is told 'refused'); no browser test of a refusing lock manager, a sign-out from a waiting tab, or the release on a read-only screen.

- 2.346: a binned person's jersey can still show on a game page (the game store has no bin mark); recordSeasonScores maps import-not-found to nothing said; the refusal case is tested by removing a grant inside one import's own save (no built-in role imports without scoring).

- 2.310: the hover magnifier and T5 §9's name-layout option are not in; Faraj's plaque logo was not brought over; the transfer starts Faraj with the banner wall, not 3D; the no-WebGL2 branch never ran in a browser here; the team page is at 199.4 of 200 KB.

- 2.349: a real league crest on the trophy plaque was never seen (an opaque crest may engrave as a dark box); game-states-test's scoring-screen step timed out once on Firefox (2026-12-07), passed on the next run.

- Travel words (about N miles, roughly N by car) are English inside the contracts helper (2.352): move them to message files when the screens of 2.357 draw them (T-187).

- The gym-in-between offer can save only a mile or two: offer it only past a real saving (2.359).

- The walk pages quote the travel screens' words in curly quotes so the screen-words test skips them: put straight quotes back as 2.354, 2.357, 2.358 and 2.360 land (2.361).

- After saving a Season setting the page returns to admin/season?section=season without season=: a league with several seasons may lose its pick (2.356).

- Where schools are is about 5,900 px for 24 schools at 390: a denser card (2.354).

- The team page's three place choices are plain radio rows; the mock draws each as a card with the gym list inside the chosen one, and No place yet as a choice (2.354).

- Suggest districts says teams where the mock says schools: the league's words have no word for a team (2.358).

- The generate screen's travel shows one table a district and says team where the mock says school (2.360).
