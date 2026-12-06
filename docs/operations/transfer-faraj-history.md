# Bringing Faraj's history over

This is the sitting where Faraj's past seasons, teams, players and games come into the platform (step 2.258). You do it yourself, at your own computer. It takes about half an hour the first time. The transfer never publishes the league: it stays unpublished until you publish it.

> **Drilled on 2026-12-06 on made-up data** (step 2.82, T-165): what was done and found is under [The drill](#the-drill). The test copy and the real database need the founder.

You do it three times, in this order, and only go on when the one before went well:

1. **Practice** on your own computer (a database folder on it, nothing on the internet).
2. **The test copy** (the practice Supabase project that holds only made-up data).
3. **The real database**, when the time comes.

## What you need

- **Faraj's export**: the hand-over's `faraj_data.json` file (the hand-over also holds README.txt, faraj_schema.sql, faraj_data.sql and two tools: only `faraj_data.json` is read), or a folder with one `<table>.json` per table. Name the file itself, not the folder it lies in: a folder is read whole, so a Temp folder full of other files is the wrong thing to name. Keep it on your computer, in a folder of your own **outside** this project's folder. Never put it in the repository and never give it to an AI session: it holds real people's names.
- **A league to put it in**, made with `npm run league:make` and not published (see [Making a league](make-a-league.md)). Its short name is what you type below. The transfer only goes into a league that is empty, or that only an earlier run of this same transfer has filled.
- **The email of the league's owner** (or an admin): the transfer acts as that account.
- For the test copy and the real database: the **two logins** and **the certificate file**, exactly as for making the league ([Making a league](make-a-league.md), "the founder types, at their own terminal"). You type the two addresses yourself, hidden; they never go in a file, in chat, or in a command an AI session runs.

## 1. Practice on your own computer

In **PowerShell**, in this project's folder. Use your own export's file in place of `$HOME\faraj-export\faraj_data.json` (a path in Temp works; with spaces in it, put it in single quotes):

```powershell
npm run seed
npm run league:make -- --name "Faraj Practice" --short-name faraj-practice --sport basketball --who-plays adults --city Springfield --time-zone America/Chicago --contact-email hello@example.test --owner-email owner@example.test --season "Practice season" --season-starts none --season-ends none --clock running --mercy-lead none --team-fouls-reset period --as you@example.test
npm run transfer:source -- --from $HOME\faraj-export\faraj_data.json --league faraj-practice --as owner@example.test
npm run transfer:source -- --from $HOME\faraj-export\faraj_data.json --league faraj-practice --as owner@example.test --apply
npm run check:source-totals -- --from $HOME\faraj-export\faraj_data.json --league faraj-practice
```

`npm run league:make` asks a question for everything its options do not give, and first lists what it is waiting for, with the option that answers each next time. The line above gives them all, so the only question left is "Make it? Type yes to go ahead": type `yes`. `--season-starts none` and `--season-ends none` leave the first season's dates out (at the question, Enter does the same). Leave out an option and it asks for that one only; press Ctrl+C at any question to stop with nothing made.

The first transfer line is a dry run: it changes nothing and says what it would make. The second makes it. The last line checks the totals.

**Then open the practice site and look.** The practice site brings the same export, through the same transfer, into a league of its own, `practice-transfer`, held in memory while it runs (it does not read the database folder above). In the same PowerShell window:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
$env:LOCAL_DATA = "made-up-database"
$env:LOCAL_SOURCE_EXPORT = 'C:\Users\you\faraj-export\faraj_data.json'
$env:PUBLIC_BASE_URL = "http://127.0.0.1:3000"
npm run dev:web
```

Put your own export's path in the second line, its `faraj_data.json` file (a path in Windows' Temp folder works, as an opened zip leaves it): replace everything after the `=` with it, in single quotes (`'C:\Users\...\faraj_data.json'`). Windows' "Copy as path" gives the path already in double quotes: paste it over the whole `'...'`, quotes and all, never inside it. A path with a quote mark at one end only is refused with a sentence that says so. While it starts, the window prints the transfer's report, the same as `--apply` above, and then `Transferred league ready (a draft only its owner sees): Practice Transfer at http://127.0.0.1:3000/practice-transfer`. The report is also written to `transfer-report.txt` beside your `faraj_data.json` (the window prints its path; each start replaces it), and printed once more when the site is ready. Then:

1. Open **http://127.0.0.1:3000/signin/made-up-people** and press **Be Practice Owner** (`owner@practice-transfer.example.test`). It reads the code for you; choose any password of 8 or more characters.
2. Open **http://127.0.0.1:3000/practice-transfer**: its seasons, standings, teams and games, and a game's box score.

There, as everywhere, the transfer leaves each season ready to show (see "After the transfer" below). On the practice site the league's starting rules are the platform's default game rules (not the `--clock`, `--mercy-lead` and `--team-fouls-reset` you chose for `faraj-practice` above). To look under your own rules, change a season's rules in **League settings** (its season, **Game rules**), then work out its standings again. The practice site hides the framework's round "N" badge that a site started this way would put in a corner (T-831); if you still see it, it is not part of the league: ignore it. Stop it with Ctrl+C. Nothing is kept: it starts over at the next start. When you are done, close the window, so the settings above go with it.

## 2. The test copy, then 3. the real database

The same three commands, with `--hosted`. Each one carries the two logins and the certificate file for that one command only, so they are never left set for anything else.

**The certificate file** is a different file for each database, and never the same one:

- For **the test copy**: download it from the test copy's project in the Supabase dashboard (its database settings, "SSL configuration", "Download certificate") and save it in this project's folder as `staging-ca.crt`.
- For **the real database**: download it from the real project's own database settings, the same way, and save it as `real-ca.crt`. In the real run, write `real-ca.crt` wherever the lines below say `staging-ca.crt`.

**Open a new terminal window for the sitting, in this project's folder** (the certificate file is found from there). Start nothing else in it, and close it when you are done: the two addresses you type live only in that window.

In **Git Bash** (on a Mac, the Terminal works the same way), type the two addresses hidden first: paste each one when the cursor waits after `read`, and press Enter; nothing shows.

```bash
read -rs MIGRATION_DATABASE_URL; echo; read -rs PLATFORM_DATABASE_URL; echo
MIGRATION_DATABASE_URL="$MIGRATION_DATABASE_URL" PLATFORM_DATABASE_URL="$PLATFORM_DATABASE_URL" MIGRATION_DATABASE_CA=./staging-ca.crt npm run transfer:source -- --hosted --from ~/faraj-export/faraj_data.json --league faraj --as owner@example.test
MIGRATION_DATABASE_URL="$MIGRATION_DATABASE_URL" PLATFORM_DATABASE_URL="$PLATFORM_DATABASE_URL" MIGRATION_DATABASE_CA=./staging-ca.crt npm run transfer:source -- --hosted --from ~/faraj-export/faraj_data.json --league faraj --as owner@example.test --apply
MIGRATION_DATABASE_URL="$MIGRATION_DATABASE_URL" PLATFORM_DATABASE_URL="$PLATFORM_DATABASE_URL" MIGRATION_DATABASE_CA=./staging-ca.crt npm run check:source-totals -- --hosted --from ~/faraj-export/faraj_data.json --league faraj
unset MIGRATION_DATABASE_URL PLATFORM_DATABASE_URL
```

Then close the window.

In **PowerShell**, the addresses are typed hidden (stars show) and last only for that window:

```powershell
$env:MIGRATION_DATABASE_URL = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString 'Migration login address')).Password
$env:PLATFORM_DATABASE_URL = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString 'App login address')).Password
$env:MIGRATION_DATABASE_CA = '.\staging-ca.crt'
npm run transfer:source -- --hosted --from $HOME\faraj-export\faraj_data.json --league faraj --as owner@example.test
npm run transfer:source -- --hosted --from $HOME\faraj-export\faraj_data.json --league faraj --as owner@example.test --apply
npm run check:source-totals -- --hosted --from $HOME\faraj-export\faraj_data.json --league faraj
Remove-Item Env:MIGRATION_DATABASE_URL, Env:PLATFORM_DATABASE_URL, Env:MIGRATION_DATABASE_CA
```

Then close the window.

The first line after the addresses is the dry run: it changes nothing. With `--apply` it works out the same plan again, shows it, shows the league as that database holds it, and only then waits:

```text
League: faraj
Database: the database postgres on db.abcdefghijklmnopqrst.supabase.co:5432, Supabase project abcdefghijklmnopqrst, NOT on this computer: a hosted database; ...

What --apply will do (worked out just now by a dry run; nothing was changed yet):
  Would make: 2 seasons, 2 divisions, 4 teams, 5 people, 6 roster places, 4 games, 3 results, 0 awards, 0 sponsors and the play-by-play of 0 games.
  Already there from an earlier run, left as they are: 0 seasons, 0 divisions, 0 teams, 0 people, 0 roster places, 0 games, 0 results, 0 awards, 0 sponsors and the play-by-play of 0 games.
  Would skip, because what they need was not made: 0 seasons, 0 divisions, 0 teams, 0 people, 0 roster places, 0 games, 0 results, 0 awards, 0 sponsors and the play-by-play of 0 games.
The league in that database: Faraj League, short name faraj, unpublished (a draft).

Supabase project: abcdefghijklmnopqrst
Check that reference against the project of THIS run in the Supabase dashboard (a practice run: the test copy’s; a real run: the platform’s real project, NOT the test copy’s), and that it is not the one in supabase/site.json, before you answer.
This changes a hosted database. To go ahead, type the league short name shown above:
```

Check three things: the project is the one you mean (in the real run, the real project, never the test copy's and never the tracker's), the numbers look like Faraj's history (on a second run they are all under "Already there"), and the league's name is the league you made for it. Then type the short name and press Enter. Anything else (even "yes") changes nothing. To stop at the question, press Ctrl+C: nothing is changed.

### When it refuses before it starts

It opens nothing, changes nothing, and says why. What to do:

- **The Al-Hadi tracker's own project** (an address with the reference in `supabase/site.json`): you have the tracker's addresses. Stop, close the window, and take both addresses from the test copy's project (or, in the real run, the platform's own project).
- **An address kept in the `.env` file**: take those lines out of `.env`, then type the addresses as above.
- **A connection without its certificate checked**: set `MIGRATION_DATABASE_CA` to the certificate file as above, and do not set `MIGRATION_DATABASE_SSL`.
- **Nobody at the terminal**, or **an automatic run (CI)**: run it yourself, typing at your own terminal window, as above.

It can also stop once it has tried to connect. What to do:

- **"Could not connect through …"**: it names the login and the likely cause. Check the address you pasted for that login (the user name, the password, the database name, the host), that you are online, and that the certificate file is the one of this same project. If an address was wrong, run the `read` line again (in PowerShell, the two `Read-Host` lines) to type both again, then run the same line again.
- **"The two logins reach different databases"**: the two addresses come from two different projects. Take both from the same project's dashboard and type them again with the `read` line (in PowerShell, the two `Read-Host` lines).
- **"… reaches a database that holds the tracker's own data"**: this is the tracker's database. Stop and close the window. Do not try again with those addresses.

And it refuses a league that is published, or that has teams, people or seasons it did not make itself: make a new league for it with `npm run league:make`.

## What a good report looks like

A made-up example:

```text
The transfer ran. The league is still unpublished: nothing was published.
Made: 2 seasons, 2 divisions, 4 teams, 5 people, 6 roster places, 4 games, 3 results, 0 awards, 0 sponsors and the play-by-play of 0 games.
Already there from an earlier run, left as they are: 0 seasons, 0 divisions, 0 teams, 0 people, 0 roster places, 0 games, 0 results, 0 awards, 0 sponsors and the play-by-play of 0 games.
Skipped, because what they need was not made: 0 seasons, 0 divisions, 0 teams, 0 people, 0 roster places, 0 games, 0 results, 0 awards, 0 sponsors and the play-by-play of 0 games.
Opened 2 seasons (Fall 2025, Spring 2026) so publishing the league shows them: the league's starting rules where a season had none, its standings worked out, each one running, the export's current season also the league's current one. Nothing was finished. Fall 2025 is a past season left running: finish each in League settings (the season) once you have checked it. Each season's rules, state and the current season stay yours to change in League settings.

Everything was placed.

For the founder to confirm (linked by the source’s own person id):
- One person in several seasons: Ada Test (Fall 2025), Ada Test (Spring 2026).
- No two different people share a name.
```

Read the "For the founder to confirm" lines: check each person really is one person. Run `--apply` again and every number moves to "Already there": that is how you know it is complete. The totals check should end with "Everything matches: no difference." or "Every difference is explained: by something the transfer listed as not placed, or by a forfeit game named below." (each forfeit difference names its game, S-218)

## After the transfer

The transfer leaves each season it brought ready to show (S-226), so when you publish the league its seasons, standings, teams, games and box scores show with no other step. The report's "Opened … seasons" line says so. What it did, and what you may still change:

- **Rules**: a season with no rules of its own got the league's starting rules (those of the league's current season when the transfer ran). Change a season's rules in **League settings** (its season, **Game rules**); its standings are worked out again when you save.
- **Standings**: worked out under those rules. If you change a result or a rule, they follow.
- **Rounds**: each week of the old site is a round of its season, named "Week 1", "Week 2" and so on, dated its first game's day (S-239). Rename a round in the season's **Schedule**; a later run leaves your name.
- **Box score columns**: a season the transfer gave its rules keeps at least the columns the export holds: with minutes, 3-pointers and free throws in the export, the standard set, so a finished game's box score shows minutes, 3-pointers, 2-pointers, free throws, points and fouls (S-239). Switch any off in the season's **Game rules** ("Statistics kept"); a later run never switches it back on.
- **A game with no day**: wherever it is listed (the schedule, the home page, a team's page) or opened, it shows its best-guess day with "(day not recorded)" and no time (S-239).
- **Seasons shown**: every season the transfer opened is running. The export's current season is also the league's current season (so the league's own starting season stops being it); every other season is a past season left running. The transfer never finishes a season. Pick another current season, or hide a running one, in **League settings** (the season).
- **A past season left running**: the "Opened" line names each. When you have checked it, and fixed what the report lists for it (below), finish it yourself in **League settings** (the season). A finished season can no longer change (only a correction with a reason, as for any finished season), which is why the transfer leaves that to you.
- **The league itself** stays unpublished until you publish it. When you run `--apply` again, a season you have given rules, shown, hidden or finished yourself is left as you chose: the run opens only a season it brings for the first time, or one an earlier run that was cut off left hidden and nobody has shown or hidden since.

## When the report lists something it could not place

Each line says what happened; most need nothing from you. What to do:

- **is registered … but on no team**: the old site had them signed up without a team, and they have no game lines. Someone registered on no team who does have lines for a team is not listed here: they come over on that team as a player added at the first game they played (S-217), and Admin → Teams shows them so. They are not treated as children for that alone: their names show as any registered adult player's do under the league's audience setting. If the league is for youth or mixed, the report lists them under "age not known: check them": in Admin → People choose "An adult", "A child" or give a birth date for each (S-219).
- **has one word for a name**: add that person by hand with a first and last name, then enter their games' numbers if they matter.
- **The captain of … matches no player**: pick the captain in the team's page.
- **is a second team of one club**: nothing; it starts as a team of its own.
- **number … is not one the platform takes**: give them a number in the roster if you want one.
- **The statistic column … has no column here** or **is kept … but the league's seasons do not show it**: change "Statistics kept" in the season's settings if you want it shown.
- **a value … is not a whole number in range**, **has a game line for a team they are not on**, **is marked as not playing but has numbers**: check that game's box score on the old site; correct it by hand if it matters.
- **has no day, nor any game of its week**: a game not played (no final score) was not brought; add it by hand if it was played. Its past season is left running, as every past season is, so you still can (see "After the transfer"). A played, scored game, or a final forfeit, with no day is brought: the report lists it under "Brought with a day worked out", and its page says the old site did not record its day. If you know its day: open the game, reopen it (give a reason), move it to its day in the schedule, then enter its score again; the note goes away. A decided game cannot be moved in the schedule without reopening it (S-216).
- **is a forfeit with … statistic values**: the old site gave this forfeit numbers but no score; nothing to do, a forfeit counts no numbers here.
- A forfeit the old site had scored (played, then ruled a forfeit) is not listed here. Before `--apply`, at a terminal, the transfer asks "Count the old site's numbers for these games?" (or give `--forfeit-numbers as-old-site` or `not-counted`). Yes, the default, as the old site counted: the game comes across as played, its numbers counting, and two standings adjustments named "Ruled a forfeit by the league" set its result to the forfeit; its page says "Ruled a forfeit by the league; the numbers count as played", and the totals check counts it the same way. No: it comes across as the forfeit, listed under "Brought as the forfeit the source says" with the old score; its page says the old site kept that score and that its numbers are not counted, and the totals check names that game for each player whose totals differ because of it. Every later run must give the same answer: the other one is refused and changes nothing. To change one game by hand, open it, reopen it and enter the score or the forfeit; with the old site's way, also take off its two standings adjustments (S-218, S-300).
- **season totals typed in by hand were not brought**: nothing; the platform counts totals from the games.
- **Media**: photos and videos are not brought (the platform has no media page yet); they are named in the report's closing part, below. The old site's text comes across where it has a place (step 2.286; see "The old site's text" below). A season's awards now come across: a name that matches nobody of the season is kept on its award as a note and listed, never dropped. Sponsors come across too: each on its season, a conference's on the division of that name, its old label as its tier. A game's play-by-play comes across too: its page shows it under "Play by play" with the line "Plays from the old site", each player by their name here, never by the names the old log kept (T-936).
- **logo not brought: add it in League settings → Your site → Sponsors**: the old site's logo address is not fetched during a transfer. The sponsor shows by its name until you add its logo there (step 2.323): choose the picture in the sponsor's box and save.
- **matches no division of the season: brought as a sponsor of the whole season**: the old conference name matches no division here. Rename the division or leave the sponsor on the whole season.
- **… plays of its play-by-play could not be read (plays …)**: the old log has a play its tracker would have refused (a foul taken back that was never given, a player swapped who was not in). Those plays are left out; the rest are brought. Nothing to do.
- **its play-by-play log could not be read: not brought**: the game's log is not in the shape the old site saves. The game and its box score are brought; it shows no play-by-play.
- **… players of its play-by-play matched no one brought: their plays are shown without a name**: a player in the log is not a registration of the game's season with a place on the team of the play. Their plays show with their team only (S-296).
- **play-by-play logs of a game not brought: not brought**: the log's game was not brought (see its own line above); nothing to do for the log.
- **second play-by-play logs of a game whose first log was read: not brought**: the export holds two logs of one game; the first is brought. Nothing to do.
- **… plays of its play-by-play beyond the 2000 a game keeps: left out**: a log far longer than any game's; its first 2000 plays are brought. Look at that game's log in the old site.
- In the "could not be read" line, only the first 20 places are listed, then "and N more".
- **The platform refused these, or left them out**: each line names the season, team, person or game and why (a name or number already taken, a tie the rules do not allow). Fix the thing it names in the league, or in a copy of the export, and run `--apply` again. Two reasons need something else:
  - **the account the transfer acts as may not do this**: the email after `--as` is not the league's owner or one of its admins. Run it again with the owner's email (or an admin's).
  - **the season is archived**: someone archived that season in the league, and an archived season cannot change. If you want the rest brought in, un-archive it in League settings and run `--apply` again; if it was archived on purpose, leave it.

**"Skipped"** in the report counts what it did not even try, because something it needs was not made: a team's roster when the team was refused, a game when one of its teams was refused, a result when its game was not made. Fix the refusal listed above it and run `--apply` again: the skipped ones then come in too.

If the totals check lists "Differences nothing explains": stop there, do not publish, and ask for help with that report (copy the lines; they hold names, so send them only to someone you trust).

## The old site's text

The old site kept its page text and settings as named pieces of text (about 30 kinds, one per season). Three have a place here, your league's own words (League settings → **Your site**):

- `about_intro` becomes the **Description** (one line under the league's name; its line breaks become spaces),
- `about_text` becomes the **About** page,
- `instagram_url` becomes the **Contact link** (a bare Instagram name such as `@myleague` becomes its address).

Each is taken from the newest season that has one (the export's current season first). It fills a field only while that field is still empty: what you typed yourself is never overwritten, and the report says "kept your own words". A value written as code (settings the old site kept as JSON) is never put on a page: the report lists it, and you type the words yourself. The report's part "The old site's text, in your league's own words" says what became of each of the three.

Two more go on your starting Home page's banner (step 2.309): `hero_badge` becomes its badge and `season_tag` its second line, chosen the same way.

The old site's saying (its Arabic line) and its English go on the banner too (step 2.317, S-322), when the export keeps them: the saying under the title, right to left, and its English on the line under it (then `season_tag` is not used). The transfer reads the saying from the first of `hero_arabic`, `hero_line`, `hero_quote`, `hero_tagline`, `arabic_line`, `tagline_ar`, `tagline` that has one, and its English from the first of `hero_arabic_en`, `hero_line_en`, `hero_quote_en`, `hero_tagline_en`, `arabic_line_en`, `tagline_en`, `hero_translation`. If your export keeps neither, type them into the banner in **Edit site**.

A week whose awards the export holds but which has no games becomes a week of its own with no day (step 2.317, T-966), so its awards show under that week on Awards and as Home's latest week.

## Your starting pages

The transfer lays out Home and Awards in the old site's order (step 2.309, 2.313): Home is the banner (the old site's badge and second line), the number tiles, the champion card, the latest results, the standings, the bracket, the latest week's awards, the season's awards and the trophy, with the platform's other home blocks after them, hidden; Awards is the champion card, every week's awards, then the season's. They go into your site's draft and, while nobody has published or changed your site's pages, are published too, so your Home looks like the old site without pressing anything once the league is published (T-956). Run the transfer again and a page you already have in your draft is left as it is, edited or not, and once you have published or changed a page the transfer never publishes again: change and publish them from Admin → **Edit site**. The report's part "Your site's starting pages" says what became of each.

Every other key is listed once under "Could not place", with how many seasons gave it, grouped by what it was for: draft, media, playoffs, schedule, rankings, other. For example, "Draft: draft_rounds (2 seasons): the draft is not on the platform yet." Only the key's name is printed, never its value.

## What did not come across, and where it is kept

Every run, a dry run too, ends with this part (step 2.288). It has one line per kind of thing left behind, each with its count and names:

- **Media**: for example "1 video link and 1 weekly slot, "Week 3 highlights"". They are kept in your export file and in this transfer's record in the database (names and links only), so nothing depends on you keeping the file. The platform has no media page yet.
- **The old site's text**: the keys that had no place (each also listed under "Could not place"). The record keeps the keys only; their text stays in your export file.
- **Other things the platform could not place**, and **rows the reader left out**: how many; each is named higher up in the report.
- **Sign-in records** (such as `login_attempts`): "not brought, by design: sign-in records stay with the old site", with their count. Nothing in them is read or kept.
- **A table the transfer does not know**: named with its count; it is not read and stays in your export file.

The last line is "Nothing else was left behind." only when the transfer's own count of every row it read equals what it brought plus what it listed. Otherwise the last line names each table whose count does not add up: look in that file of your export before going live, and tell the lead.

A dry run says the record "would be kept"; only a run with `--apply` keeps it. Each run that writes keeps a record of its own.

## If it stops halfway

Nothing is lost and nothing is published. If you closed the window, open a new one and type the two addresses again first. Run the same `--apply` command again: it finds everything the first run made ("Already there") and carries on from where it stopped. When that `--apply` has finished without stopping, run the totals check (the `check:source-totals` line) again, so the totals are checked on what is there now. If it says the league was published while it ran, it stopped on purpose (the transfer only goes into an unpublished league): ask for help before going on. If it stops again with "Something unexpected went wrong", stop and ask for help; do not delete anything.

## The drill

**Drilled on 2026-12-06 on made-up data** (step 2.82), on this computer, by a builder session, on a PGlite database in the lane's folder, with a made-up export in the hand-over's single-file shape (`{ "tables": {...} }`, two seasons, four teams; the one the `awards-page-test` browser test writes). Nothing real was opened.

1. `npm run seed`, then the `npm run league:make` line of "1. Practice on your own computer", answered `yes`. **Found:** the line did not give the sport, so it asked "Sport" before "Make it?"; `--sport basketball` is now in the line, and with it the only question was "Make it?".
2. The transfer's dry run, then `--apply`: the export was read in full, and the report listed what it could not place (one thing, kept in the export) and what it left behind.
3. `npm run check:source-totals`: "Checked 4 teams' records and points and 1 players' season totals against the export … Everything matches: no difference."
4. `--apply` a second time: "Made: 0 seasons, 0 divisions, 0 teams, 0 people …" and "Already there from an earlier run, left as they are: 2 seasons, 2 divisions, 4 teams, 4 people, 4 roster places, 3 games, 3 results, 7 awards …": nothing changed.

Not drilled: needs the founder. The practice site's look (`npm run dev:web` with `LOCAL_SOURCE_EXPORT`) was not opened in this drill (the browser tests that start it with a made-up export, such as `awards-page-test`, open it on every run), and neither run 2 on the test copy nor run 3 on the real database was tried: both need the founder's logins and certificate files, and run 3 Faraj's real export. The founder's run on real data is the proof, and is a line of the stage report's checklist.
