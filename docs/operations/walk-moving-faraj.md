# Walk: you are Faraj League's owner, moving its history over

<!-- Editing this page: a text in straight quotes, "like this", is the exact words of a screen
and a test (tests/first-test-words.test.mjs) checks it against the English message files; a
"…" inside it stands for a part that changes (a name, a number). Anything else that needs
quotation marks (what you type, a name from the export, a line the black window prints) goes
in curly quotes, “like this”, which the test leaves alone. -->

This walk checks that Faraj League can be moved onto the platform: its seasons, games, standings, totals and awards, and now its look and its pages. It ends with a list, row by row, of what Faraj has today and whether the platform shows it yet (“done” or “not yet”, with the step that did it or will).

**Ready to walk, with gaps.** The history, the playoffs and the bracket, the champions and the starting pages are all here to walk (steps 2.286 to 2.309 and 2.313). Four things are not: the 3D trophy waits for your yes to bring the old site's trophy code over (step 2.310), changing the background in Edit site is not built, and the draft, the media pages, the power rankings and the MVP ladder are not on the platform. The last part of this page lists them.

In this walk you are the owner of Faraj League. You bring the old site's export into a practice league on your own computer, read what the transfer says it did, look at the new site beside the old one, change it in Edit site and publish it, open the playoffs and the awards, and look at a player's totals. Nothing goes on the internet. It takes about an hour.

The export holds real people's names. It stays on your computer, in a folder of your own **outside** this project's folder. Never paste the black window's text, or a picture of it, into a chat or an AI session: it lists names. If something goes wrong, say in your own words which step and which line, without the names.

## Start the practice site for it

You need the project on your computer once, on the branch `build/stage-1` (see [the first test](first-test.md), “By hand”: `git clone`, `git checkout build/stage-1`, `npm ci`). Then open **PowerShell** in the project's folder and type these lines, one at a time. Put your own export's path on the third line, between the single quotes: the hand-over's `faraj_data.json` file itself (the hand-over's other files, README.txt, faraj_schema.sql, faraj_data.sql and the two tools, are not read). Name the file, not the folder it lies in; a path in Windows' Temp folder, as an opened zip leaves it, works.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
$env:LOCAL_DATA = "made-up-database"
$env:LOCAL_SOURCE_EXPORT = 'C:\Users\you\faraj-export\faraj_data.json'
$env:PUBLIC_BASE_URL = "http://127.0.0.1:3000"
npm run dev:web
```

Windows' “Copy as path” gives the path already in double quotes: paste it over the whole `'...'`, quotes and all, never inside it.

**A game the old site scored and then ruled a forfeit** counts its players' numbers as played, as the old site did (step 2.287). Step 9 below shows it.

Stop the site with Ctrl+C. Nothing is kept: the next start brings the export over again from the beginning. When you are done, close the window, so the lines above go with it.

## The walk

1. **Start the practice site (step 2.301).** Do the lines above. While it starts, the window prints the transfer's report and then a line that starts with `Transferred league ready (a draft only its owner sees)` and the league's address, `http://127.0.0.1:3000/practice-transfer`. When the rest of the start is done it prints “The site is ready.” and the whole report once more, so the report is the last thing above the cursor; the same report is in `transfer-report.txt`, a file beside your `faraj_data.json` (each start replaces it). You should see no “Edge Runtime” warning and no “had an error” line. If you do, or if it says the export could not be brought, read the sentence in brackets (most often it is the path on the third line) and tell the lead.
2. **Read the transfer's report.** It starts with `The transfer ran. The league is still unpublished: nothing was published.` Then come `Made: …` (seasons, divisions, teams, people, roster places, games, results, awards and sponsors), `Already there …`, `Skipped …` and the `Opened … seasons` line; what it could not place; and the names “for the founder to confirm”. Near the end are two parts that are new: “The old site's text, in your league's own words”, and “Your site's starting pages (Admin → Edit site):”, which says, page by page, that Home and Awards were laid out in the old site's order. [What a good report looks like](transfer-faraj-history.md#what-a-good-report-looks-like) shows one; [When the report lists something it could not place](transfer-faraj-history.md#when-the-report-lists-something-it-could-not-place) says what to do about each line. The draft, media, power rankings and the MVP ladder are listed there as left behind: that is expected.
3. **Sign in as the league's owner.** Open `http://127.0.0.1:3000/signin/made-up-people`. The page says "Be a made-up person". Press "Be …" for “Practice Owner”, choose any password of 8 or more characters. You land on "Your account", where “Practice Transfer” is under "Your leagues".
4. **See the site beside the old one.** Open `http://127.0.0.1:3000/practice-transfer` (only you, its owner, can see it: it is a draft). It is drawn in Faraj's colours and fonts (step 2.306): the dark navy page, gold and teal, Cinzel titles. Home is in the old site's order: the banner with its badge and season line, the number tiles, the champion card, the latest results, the standings (compact), the playoff bracket, the latest week's awards and the season's awards. Tap "Awards": the champion card comes first, then every week's awards, then the season's. Open the old site (or the pictures in `docs/build/handover/faraj-side/index.md`) next to it. What differs is the 3D trophy, the logo, the draft and media (last part of this page).
5. **Edit site: add the trophy to Home.** Open your account, "Admin", then "Edit site". It says "Your changes are a draft. Visitors see your site as it is until you press Publish." Choose the page "Home". Every block has "Edit", "Move up", "Move down", "Hide" (or "Show") and "Remove". Find where you want the trophy, press "Add a block here", and choose "Trophy". Press "Edit" on it and pick its style: "A list" or "Banners on a wall". You should see "Saved to the draft." and the trophy drawn on the page. The 3D trophy is not among the styles yet (step 2.310). Use "Move up" or "Move down" to place it. Press "Hide" on a block and the page draws without it, with "Hidden: visitors do not see it" on the block; "Show" brings it back.
6. **Edit site: the background (not yet).** The old site has a quiet geometric pattern behind its pages. The platform can hold it (step 2.306 added a plain or geometric background to a design), but Edit site has no Design panel yet, so you cannot change the background by hand today. Nothing to do here; this is the first row of “not yet” below.
7. **Publish.** In Edit site press "Publish". You should see "Published. Visitors now see these pages." Open the public Home in another window: the trophy is there. Until you pressed it, a visitor saw the page as it was.
8. **Playoffs and the bracket (steps 2.302 to 2.304).** The transfer put the old site's playoff weeks in a playoff stage of their own, and built the bracket the old site's way: the last playoff week's games 1 and 2 are the semifinals, game 3 the final. On the public Home the bracket block is titled "Bracket", with "Playoffs" over it, "Semifinal 1", "Semifinal 2" and "Final", and "To be decided" in a slot whose game is not over. Open the standings: they count the regular season only, and say so. Open the statistics page, a team's page and a player's page: each offers "Regular season", "Playoffs" and "All", starting on "Regular season"; a player's playoff points are in "Playoffs" and "All" and not in "Regular season". As the owner, in Admin → Schedule, a playoff round says "Playoffs" and offers the way to take the mark off, and the "Playoff bracket" at the foot shows the slots and "Save the bracket".
9. **Season awards and champions (step 2.305).** On a season's home, tap "Awards". The page lists each week ("Week …") with its awards and winners, then "Season awards": the Championship with the champion team and its roster (the captain marked "(captain)"), Most Valuable Player, Scoring Leader, Playoffs MVP and Defensive Player of the Year. A name that matched nobody says "Name not matched". As the owner open Admin, "League settings", "League", "Awards": each award has a "Name" box and "Rename"; under "Names not matched" are the old names that matched nobody, each with "Remove this name"; below, "Give an award" gives one by hand and "Add an award" adds one your league gives; each given award has "Change" and "Remove".
10. **Your league's own words and the sponsors.** In "League settings", "League", open "Your site". It says "Your own words on your public site. Each is optional and shown as plain text, exactly as you type it." The transfer filled “Description”, “About” and “Contact link” from the old site (step 2.286); type your own lines in "About" and tap "Save your site". The public menu then holds "About". On the current season's home, near the bottom, "Sponsors" lists the old site's sponsors by tier (they are hidden on Home until you show them in Edit site, so tap "All sponsors" from the menu if you do not see them); a sponsor's old logo is not brought.
11. **The totals (steps 2.80, 2.287).** On the public site tap "Teams", a team, then a player. The page shows "Season totals", with "Totals" and "Per game" rows added up from the games. Compare one or two players with the old site: they match, including a game the old site scored and then ruled a forfeit (its page says "Ruled a forfeit by the league; the numbers count as played"). Start the site with `LOCAL_FORFEIT_NUMBERS=not-counted` to see the other answer. [Bringing Faraj's history over](transfer-faraj-history.md) explains every difference, and shows how to run the full totals check.
12. **An old game's play by play (step 2.284).** Open a played game of an old season. Under the box score, "Play by play" lists the old site's plays, a period at a time.

If a step is not as written here, tell the lead which step and what you saw (without names).

## What Faraj has today: done, or not yet (F-1)

This is the acceptance list the spec gives (P9, decision F-1): Faraj can move once every row is shown on the platform. "Done" means this walk shows it; “not yet” means it does not, and the step or reason is given.

| What Faraj has today                                                                | Status  | Where                                                                                                                     |
| ----------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------- |
| Dark navy, gold and teal look, its fonts                                            | done    | 2.306; walk step 4                                                                                                        |
| Its logo                                                                            | not yet | no step: the old logo is not brought                                                                                      |
| Menu: Home, Standings, Schedule, Teams, Players, Stats, Awards, About, Sponsors     | done    | walk steps 4, 8, 9, 10, 11 (the menu editor itself is not walked)                                                         |
| Menu: Draft, Media                                                                  | not yet | the draft and media are not on the platform                                                                               |
| Phone menu as a slide-in drawer, season picker at the bottom                        | not yet | not walked here                                                                                                           |
| Season picker                                                                       | done    | walk step 4                                                                                                               |
| Home banner with a badge and season tag                                             | done    | 2.309; walk step 4                                                                                                        |
| Home tiles: teams, players, conferences, weeks played                               | done    | 2.309; walk step 4                                                                                                        |
| Home: recent matchups, standings preview, recent awards, season awards              | done    | 2.309; walk step 4                                                                                                        |
| Everything on the home page clickable                                               | not yet | not checked in this walk                                                                                                  |
| 3D champions trophy with engraved plates                                            | not yet | 2.310: waits for your yes to bring the old site's trophy code (a list and a wall of banners are done, 2.307; walk step 5) |
| Champion card                                                                       | done    | 2.305, 2.313; walk steps 4, 9                                                                                             |
| Champion team photo                                                                 | not yet | no step                                                                                                                   |
| Two conferences (Mecca, Medina) with their names                                    | done    | 2.58; walk step 2 (their own colours: not yet, no step)                                                                   |
| Standings with seeds and the tiebreakers                                            | done    | walk steps 4, 8                                                                                                           |
| Schedule by week; week picker; team filter                                          | done    | walk step 4                                                                                                               |
| Matchup cards, box scores                                                           | done    | walk steps 4, 11, 12                                                                                                      |
| Edit Full Schedule grid                                                             | not yet | not walked here                                                                                                           |
| Teams page: cards, record, seed, roster                                             | done    | walk steps 4, 11                                                                                                          |
| Player stats: leaders and a table, regular season and playoffs                      | done    | 2.303; walk steps 8, 11                                                                                                   |
| Live courtside tracker                                                              | not yet | not part of this walk                                                                                                     |
| Forfeits; players marked did-not-play                                               | done    | 2.287; walk step 11                                                                                                       |
| Weekly awards (Akhlaq, Men of the Match) and season awards (Champion, MVP, Scoring) | done    | 2.282, 2.305; walk step 9                                                                                                 |
| MVP ladder                                                                          | not yet | not on the platform                                                                                                       |
| Power rankings                                                                      | not yet | not on the platform                                                                                                       |
| Draft: player bank, captains, pick timer, recap                                     | not yet | not on the platform                                                                                                       |
| Media by week: Top Plays, Baseline Episodes, Match Highlights; Instagram button     | not yet | not on the platform (the Instagram address comes over as “Contact link”, step 10)                                         |
| About page, with its Arabic text                                                    | done    | 2.285, 2.286; walk step 10                                                                                                |
| Conference descriptions that expand                                                 | not yet | not walked here                                                                                                           |
| Sponsors per season, in tiers, including conference sponsors                        | done    | 2.283; walk step 10                                                                                                       |
| A logo per season                                                                   | not yet | no step: no season logo is brought                                                                                        |
| Admin signs in with one shared password                                             | done    | each admin has their own account (better); walk step 3                                                                    |
| Admin is the public site with edit buttons; Edit site                               | done    | 2.308; walk steps 5, 7 (the background and pencils on the public pages: not yet)                                          |
| Spreadsheet export for backup                                                       | not yet | not walked here                                                                                                           |

The rows marked “not yet” that name no step have none planned yet: the lead will give each one a step before Faraj moves.

## What else is not in yet

- **Changing the background by hand** (the Design panel of Edit site, step 2.308 part c): the platform holds the pattern, but no screen sets it.
- **Adding a program by hand** (stage 6), **result disputes**, and **the public “go live” button**: none is built yet.
