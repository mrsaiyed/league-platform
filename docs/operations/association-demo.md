# Getting the association demo ready

This is the sitting where you build the demo league for the association (step 2.271): a league of the school kind, its districts and member schools, and Al-Hadi's games from the tracker, so the association sees what every school would have if it was offered through us. You do it yourself, at your own computer. Nothing here publishes anything: the league stays unpublished until you publish it.

This is the procedure “load the demo league”. Its step 4 is the Al-Hadi transfer, which [Running the Al-Hadi transfer](run-the-al-hadi-transfer.md) explains on its own.

> **Drilled on 2026-12-06 on made-up data** (step 2.82, T-165): what was done and found is under [The drill](#the-drill). Runs 2 and 3 need the founder.

## The hard limits (read these first)

- **Real data never goes into the test copy.** The test copy (the practice Supabase project) holds only made-up data, and AI sessions may use it. So the real school and district names and Al-Hadi's real backup go only into the real database, in the third run below, never into the test copy.
- **Al-Hadi's players are children.** Their names are shown as first name and last initial (like “Jordan E.”), never in full. That holds only while the league's "Who plays?" is "Under-18s": the tracker never knew their birth dates.
- **Never paste the terminal's output, or a picture of it, into a chat or an AI session.** With the real backup it lists every child's full name. If something goes wrong, say in your own words which step and which line, without the names.
- **The tracker's Supabase project is the live one.** No AI session and no build ever connects to it. Only you make its backup, at your own computer.
- **Nothing real goes into this project's folder.** The real structure file and the tracker backup stay in folders of your own **outside** this project's folder. With `--hosted` the commands refuse a file or folder inside it, and the backup's working copy goes in your computer's temporary folder. Never give either to an AI session.
- **The real run, and showing the demo, are your own acts, after the school's written yes.** Until then, nobody else sees it.

## Three runs, in this order

As for [Faraj's history](transfer-faraj-history.md), you do it three times, and only go on when the one before went well:

1. **Practice on your own computer**, with the made-up association, Larkvale, and a made-up backup: “The practice run” below. Nothing on the internet, nothing real.
2. **The test copy**, with made-up files only: the Larkvale structure file below (saved in a folder of your own outside this project) and a made-up backup. **Never the real structure file and never Al-Hadi's real backup.** Real data never goes to the test copy.
3. **The real database**, after the school's written yes, as your own act at your own terminal: the platform's own Supabase project for real leagues, never the test copy's and never the tracker's (the one in `supabase/site.json`). It is yours: its two logins and its certificate come from that project's own dashboard, only you type them, and no AI session runs this run, opens its addresses or sees its output. Only here do the real structure file and Al-Hadi's real backup come in.

Runs 2 and 3 follow the same steps below; where they differ, the step says.

## What you need

1. **The structure file**, in a folder of your own outside this project, for example `C:\Users\you\association\districts-and-schools.json`. In run 2 it is the made-up Larkvale file below, word for word. In run 3 it is the real one you write yourself, in the same shape.
2. **A tracker backup**, a folder outside this project. In run 2 a made-up one (see “What does not work yet”). In run 3 Al-Hadi's real backup, which you make from the tracker with `npm run stats:copy` (step 4), for example `C:\Users\you\alhadi-backup`.
3. **The email of the league's owner** (or an admin): the commands act as that account.

### The structure file's shape

One list of districts; each district has a name and the names of its member schools. A made-up example (Larkvale, as the tests use it):

```json
{
  "districts": [
    {
      "name": "Larkvale North District",
      "schools": ["Larkvale Prep", "North placeholder school 1", "North placeholder school 2"]
    },
    {
      "name": "Larkvale South District",
      "schools": ["South placeholder school 1", "South placeholder school 2"]
    }
  ]
}
```

- Each district becomes a district (a group of teams) of the league's current season, and each school a team in it.
- The school that keeps statistics with the tracker must be written **exactly as the tracker names it**, so its games find it.
- Every other school is a placeholder: give it a real name if the association agrees, or a plain one like “North placeholder school 1”. A placeholder has no players and no numbers.
- The same name twice, a missing comma or quote, or any other key than `districts`, `name` and `schools` is refused, and nothing is changed.

## Where it runs: one terminal window per run

The commands carry the database's two logins and its certificate file for that window only, so they are never left set for anything else. The certificate is a different file for each database:

- **Run 2, the test copy**: download it from the test copy's project in the Supabase dashboard (its database settings, “SSL configuration”, “Download certificate”) and save it in this project's folder as `staging-ca.crt`. Take both logins from the test copy's project.
- **Run 3, the real database**: download it the same way from the platform's own real project and save it as `real-ca.crt`; write `real-ca.crt` wherever the lines below say `staging-ca.crt`. Take both logins from that real project's dashboard, never the test copy's and never the tracker's.

**Before run 2, write down both project references** (the 20 letters in each project's dashboard address and in its database settings): the test copy's and the platform's real project's, on paper, side by side. Every command prints a line “Supabase project: …” before its question. In run 2 it must be the test copy's. **In run 3 it must be the real project's: if it matches the test copy's, stop at once** (press Ctrl+C: nothing is changed), close the window, and type the real project's logins in a new one. The terminal cannot tell the two apart for you.

**In run 3, make Al-Hadi's backup first, in a window of its own** (step 4 says how), and close that window. Then **open a new PowerShell window for the sitting, in this project's folder**, start nothing else in it, and type the two addresses hidden (stars show):

```powershell
$env:MIGRATION_DATABASE_URL = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString 'Migration login address')).Password
$env:PLATFORM_DATABASE_URL = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString 'App login address')).Password
$env:MIGRATION_DATABASE_CA = '.\staging-ca.crt'
```

Every command of steps 1, 2 and 4 is then typed in that window. When the sitting is over:

```powershell
Remove-Item Env:MIGRATION_DATABASE_URL, Env:PLATFORM_DATABASE_URL, Env:MIGRATION_DATABASE_CA
```

and close the window. (In Git Bash or a Mac's Terminal, type the addresses with `read -rs` as the Faraj page shows, and put the three settings before each command.)

Without `--apply` (or `--run`) a command only shows its plan. With it, it first shows where it goes, the plan and the league as that database holds it, then waits for you to type the league's short name: check that the Supabase project named is the one of this run (run 2: the test copy's; run 3: the platform's real project) and never the one in `supabase/site.json` (the tracker's), and check the league's **name** on the line “The league in that database: …”, not only its short name: typing a short name only repeats what you put after `--league`. Then type it. Anything else (even "yes") changes nothing; Ctrl+C stops it and changes nothing. If it refuses before it starts (the tracker's own project, an address kept in `.env`, no certificate, not at a terminal), it opens nothing and says why: what to do is in the Faraj page, “When it refuses before it starts”.

## The steps

### 1. Make the league of the school kind

Make it with `npm run league:make -- --hosted` (run 2: a made-up name, like “Larkvale practice”), exactly as in [Making a league](make-a-league.md) (its practice run on the test copy; in run 3 the same with the real project's logins), with `--who-plays under-18s`. Then sign in to that database's website as the owner and open the league's admin home: the set-up starts with "What kind of league is it?". Choose "School league". On "Who plays?" choose "Under-18s". On "How many districts?" press “Skip this question”: the structure file brings the districts. (Until a change on its way lands, that button still reads "Skip".)

### 2. Load the districts and schools from your file

Run 2: the made-up Larkvale file. Run 3: your real file. Either way it stays in your own folder outside this project (a file inside it is refused). In the sitting's window:

```powershell
npm run league:structure -- --hosted --from $HOME\association\districts-and-schools.json --league <short name> --as owner@example.test
npm run league:structure -- --hosted --from $HOME\association\districts-and-schools.json --league <short name> --as owner@example.test --apply
```

The first line changes nothing: it lists each district and school with “would make” or “already there”. The second shows that list again under “What --apply will make”, the league as that database holds it, and the Supabase project, then asks for the league's short name; typed, it makes them and ends with “Made 2 districts and 5 schools.” (your numbers) and “Everything in the file is in the league.” Run the second line again and it makes nothing: everything is “already there”. That is how you know it is complete.

### 3. Put the league's games in the schedule, with the other schools' results

In the league's admin, open the schedule, then "Import games from a spreadsheet": one spreadsheet saved as CSV with one row per league game, every school's (run 2: made-up rows between Larkvale schools; run 3: the real games). Its columns are `Date`, `Time`, `Home`, `Away`, `Home score` and `Away score`, the team names as in your structure file:

- **Al-Hadi's games**: date, time, home and away, and **both score cells left empty**. Their results come from the tracker in step 4, with the box scores.
- **Every game between two other schools**: the same, and its final score in `Home score` and `Away score` (from the association's published results).

For example (made up):

```csv
Date,Time,Home,Away,Home score,Away score
2026-01-05,18:30,Larkvale Prep,North placeholder school 1,,
2026-01-08,18:00,North placeholder school 1,North placeholder school 2,50,40
```

Before you press "Add … games to the schedule draft", the preview must say how many games and “… of them have final scores.”: that second number is the number of games between two other schools. Then "Publish this schedule". The season does not need to be shown to visitors for the transfer to find its games: show it when you are ready (League settings, the season); the league itself stays unpublished either way.

**If you filled an Al-Hadi game's score by mistake**, that game counts as decided by the spreadsheet, and step 4's dry run shows it as a game with a problem (“The game here already has a result entered by hand or imported.”): it is never brought twice, but its box score does not come until you reopen that game in the admin, as the message says, and run the dry run again.

**The other schools' scores after publishing.** The import keeps each final score until its game is published. "Publish this schedule" then records them and says how many were recorded, are waiting, refused, left alone or postponed (step 2.336). A score still waiting later (its game published afterwards) is recorded by the past import's "Record the final scores" button on the import page.

### 4. Bring Al-Hadi's games from the tracker

**Run 2 uses a made-up backup only, never this one.** In run 3 only, make Al-Hadi's real backup yourself, before the sitting, in a window of its own (never the sitting's window), into a folder of your own outside this project:

```powershell
npm run stats:copy -- --from DATABASE_URL --to $HOME\alhadi-backup
```

Never add `--yes`. Without its options this command copies the other way, from this computer **up to the live tracker**, so it must ask you first. Before you answer “Copy now?”, read its first two lines:

- `From:` must say `PostgreSQL at` and the tracker's host (the hosted tracker).
- `To:` must say `local PostgreSQL in` and your own folder outside this project (here `alhadi-backup`).

If `From:` says `local PostgreSQL`, or `To:` says `PostgreSQL at`, or anything else, answer `N` (or press Enter): nothing is copied. Close the window and ask for help, in your own words.

If a transfer is stopped part-way (Ctrl+C, the window closed, the computer off), it may leave a copy of the backup in your computer's temporary folder: open it (in PowerShell, `explorer $env:TEMP`) and delete any folder whose name starts with `tracker-backup-`. In run 3 that copy holds the children's names.

Then, in the sitting's window, bring it over, first as a dry run:

```powershell
npm run transfer:tracker -- --hosted --backup $HOME\alhadi-backup --league <short name> --season <season> --as owner@example.test
npm run transfer:tracker -- --hosted --backup $HOME\alhadi-backup --league <short name> --season <season> --as owner@example.test --run
```

The dry run lists the teams it found, the players it will add with their numbers, and each game with “Transfer” or a problem. It ends with a line like “4 games to transfer, 0 already here, 0 not transferred, 0 games with a problem.” Only go on with `--run` when that last number is 0. Before `--run`, open League settings in the browser and check that "Who plays?" says "Under-18s": the tracker has no birth dates, so that answer is what keeps the children's names to first name and last initial. With `--run` it shows the same plan under “What --run will do”, the league and the Supabase project, then asks for the league's short name. The other schools' players are not brought: those games show only that school's totals.

### 5. Check it, team by team

- **The school that keeps statistics (Al-Hadi's)**: its schedule, every result, its place in the table, its roster with the season's numbers, and each game's box score. Names show as first name and last initial. **If any full surname shows anywhere, stop**: do not publish or show the league, set "Who plays?" to "Under-18s" in League settings, and look again.
- **A school that does not keep statistics** (every other one): it still has its schedule, its results and its place in the table, with no players and no box score.
- **A placeholder with no games**: it is in its district and in the table, with nothing played.
- **How a school turns statistics on**: the switch the design calls “keeps statistics” (Admin, Teams, the school) is designed but not built yet (see the end). Today any game can still be scored live or have its box score filled in, and then that school's numbers show.

### 6. The notice and the names

In League settings:

- "The notice on public pages": write “Unofficial demo, not run by the association” (your own words). It shows at the top of every public page.
- "Hide from search engines": on. A league with children in it is never shown by search engines anyway.
- "Names on public pages": leave children as first name and last initial, and never switch on "Children's full names".

### 7. Before you publish: confirm the privacy choices

The league has under-18s, so it cannot be published until its privacy choices are confirmed (P3 section 3): publishing is held back (P3 calls it a “must fix”) until "Names on public pages" has been saved by the league itself. Confirm all four, then publish (S-366, decided for you):

- **Names on public pages** (League settings, "Privacy and public site"): "First name and last initial for everyone, adults and children", and press save even though it already shows that choice. "Children's full names" stays off.
- **Player pages** (League settings, "Features"): off, as a youth league starts.
- **Statistics**: "Who sees a new team's statistics" (League settings) on "Only the team's staff and the league's admins". Then, in each team's page, "Who sees this team's statistics": "Everyone" only for the school that keeps statistics (Al-Hadi's), and staff only for every other school.
- **The league finder** (League settings, "Profile"): "List the league in the league finder" off. The demo is shown by its link.

Then look at a public page signed out (a private window): no full surname anywhere, no player page, and statistics only for Al-Hadi's school.

## Places and travel

The practice run's made-up Larkvale league (`npm run seed`) has all its 24 schools placed: each school has an invented town (its first name word and “TX”, like “Rushfennel, TX”), its gym has an invented point and an invented ZIP code, and each team has its gym as its home. Nothing was looked up and no real town, ZIP code or street is used (design: `docs/design/divisions-by-place.md`, section 9). The seed counts 24 placed schools and refuses to load fewer. The screens are in (steps 2.354 to 2.362). Sign in as the Lark Owner and start on Admin home; every step below is a tap, never a typed address:

1. **The way in.** At the top of Admin home, choose the season 2026–27 (the draft next season the seed adds, with the same schools and no games, S-442): in the played season 2025–26 every school has games, so a suggestion shows each one “Has games: stays”. Then there are three ways to the Districts page: "Season settings" in the menu, and its “Districts” button; "Teams" in the menu, and the line "Districts: check the trips, or suggest by distance" beside "Where schools are"; or "Where schools are" itself, where "Next: check your districts" shows once at least one school has a place.
2. **Districts.** The Districts page says under each district its longest trip. District 4 is the long one: Vantmesa Collegiate to Rushfennel STEM, about 75 miles (roughly 2 hours by car), past the league's long-trip figure, with a warning. The other districts' longest trips are about 50, 35 and 45 miles.
3. **Suggest.** Tap “Suggest districts by distance”, ask for 4 districts and keep sizes even. The page shows “Longest trip: about 75 miles today, about 40 miles suggested.” and that 13 of the 24 schools would move. Nothing changes yet.
4. **Use.** Tap “Use these districts”: 13 schools move, and the longest trip of any district falls to about 40 miles. Only now is anything saved.
5. **Generate.** Back on Admin home, tap "Schedule" in the menu and open "Generate a schedule". The Travel card has "Share long trips fairly" and a gym in between on. Generate: each school's home games are at its own gym, each team's miles show with a rough time, the long trips are kept off the school nights, and "A gym in between?" offers Umberfell Prep Gym for Pebblewick Charter and Rushfennel STEM; "Play it there" moves that one game.

Miles are in a straight line; driving is longer. All of this is staff only: no public page shows a place (a test opens every public page of the league to check, step 2.362).

## The practice run

The whole chain is practised on the made-up association, Larkvale, and a made-up backup, by one test. In this project's folder:

```powershell
npx vitest run packages/database/src/transfers/association-demo.test.ts
```

It makes a league, chooses the school kind, loads the districts and schools from a made-up file outside the project, puts one school's games in the schedule and publishes it, and, with the season not shown to visitors, brings that school's four games from a made-up backup. It then checks that the school has its full season (every game final, its players, its box score lines) and that every other school is a placeholder (in its district and the table, with no players and no lines). It should end with “2 passed”. It also checks that, with “Who plays?” on Under-18s, every transferred player's public name is first name and last initial (“Ada E.”). A second test, `association-demo-other-schools.test.ts`, does step 3 with the other schools' results alongside the transfer (see [The drill](#the-drill), item 5). They run on a database in memory; the `--hosted` way of `league:structure` is tested on a throw-away database server on this computer, and of `transfer:tracker` only up to reading the backup (`tests/real-postgres/structure-tracker-hosted.test.ts`).

## What does not work yet

- **No made-up backup to take to the test copy yet.** The practice run makes its made-up backup inside the test and removes it; a command that writes a made-up Larkvale backup into a folder of your own is not built yet. Until it is, in run 2 do steps 1 to 3, 5 and 6 and skip step 4. Never use Al-Hadi's real backup instead.
- **Not yet run on the test copy itself.** The `--hosted` way is tested on made-up databases on this computer only; run 2 is its first run on the test copy, and it goes before run 3 for that reason. The whole tracker transfer with a backup has been run on a database in memory, not yet on a hosted one.
- **The “keeps statistics” switch** (S-237) is designed in [League types and presets](../design/league-types-and-presets.md), section 3, but not built.
- **The school kind cannot be chosen at the terminal**: only the set-up screens choose it.

## The drill

**Drilled on 2026-12-06 on made-up data** (step 2.82), on this computer, by a builder session, on PGlite databases only. Nothing real was opened.

1. `npx vitest run packages/database/src/transfers/association-demo.test.ts`: 2 passed. It makes the league, chooses the school kind, loads the districts and schools, puts one school's games in the schedule, brings them from a made-up backup, and checks the names rule for under-18s.
2. `npm run seed`: the made-up league of the demo's shape, Larkvale, loaded in 17 seconds with its tracked school's games transferred, its tracked school's statistics for everyone and every other school's for staff only, as step 7 asks.
3. The Al-Hadi transfer's own command on the seed's made-up backup: see [Running the Al-Hadi transfer](run-the-al-hadi-transfer.md#the-drill).
4. Step 7's switches were checked against the words League settings shows (`packages/site/src/messages/en/admin-settings.ts`, `packages/site/src/messages/en/admin-teams.ts`); the publish check's privacy item and the switches are opened in a real browser on every run by the kept browser tests `privacy-names-test` and `league-profile-test`, which this drill did not rerun.

5. **The other schools' results together with the transfer** (step 2.332, stage 2 report F2): `npx vitest run packages/database/src/transfers/association-demo-other-schools.test.ts`, 2 passed. One spreadsheet of nine games: the tracked school's four with empty score cells and five games between two other schools with their final scores. After publishing, the five scores are recorded (as the `record_imported_scores` command does; the website has no button for it yet), then the dry run says “4 games to transfer, 0 already here, 0 not transferred, 0 games with a problem.” and the run brings them. The season then has exactly nine games, all final; only the tracked school has box score lines; and the table matches sums made by hand from the spreadsheet: Larkvale Prep 4 played, 4 won, 28 points for, 8 against; North 1: 5, 2–3, 145–144; North 2: 4, 1–3, 104–119; South 1: 3, 1–2, 152–157; South 2: 2, 1–1, 85–86. Run again, both record and bring nothing (the four games “already here”, still nine games). With one of the tracked school's score cells filled by mistake, that game is a problem in the dry run (“1 game with a problem.”), the run is not ready, and there are still nine games.

Not drilled: needs the founder. Run 2 on the test copy and run 3 on the real database (their logins, the certificate files, Al-Hadi's real backup and the school's written yes), the terminal's `--hosted` commands of steps 1, 2 and 4, and publishing itself.
