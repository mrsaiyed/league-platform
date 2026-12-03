# Walk: you are Faraj League's owner, moving its history over

<!-- Editing this page: a text in straight quotes, "like this", is the exact words of a screen
and a test (tests/first-test-words.test.mjs) checks it against the English message files; a
"…" inside it stands for a part that changes (a name, a number). Anything else that needs
quotation marks (what you type, a name from the export, a line the black window prints) goes
in curly quotes, “like this”, which the test leaves alone. -->

This walk checks Faraj's history: seasons, games, standings, totals and awards. It does not yet look like Faraj (steps 2.300 to 2.310).

**Not yet: wait for the lead's word.** This page is ready for you to walk only once step 2.312 is done; until then it is written down for the builders, not for you. The look (Faraj's colours, pictures and pages) comes with steps 2.306 to 2.309, so this walk does not check it: it checks that the history came over right.

In this walk you are the owner of Faraj League. You bring the old site's export into a practice league on your own computer, read what the transfer says it did, write your league's own About page, open the awards, and look at a player's totals. Nothing goes on the internet and nothing is published. It takes about half an hour.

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

**The forfeit choice is not there yet.** The plan is a line here that says how a forfeit the old site had scored should count. That choice (step 2.287) is not built yet, so there is no such line today: a ruled forfeit counts as a forfeit, with no players' numbers. Step 7 below shows what that changes.

Stop the site with Ctrl+C. Nothing is kept: the next start brings the export over again from the beginning. When you are done, close the window, so the lines above go with it.

## The walk

1. **The transfer runs as the site starts.** While it starts, the window prints the transfer's report (the same report as `npm run transfer:source -- ... --apply` in [Bringing Faraj's history over](transfer-faraj-history.md)), and then a line that starts with `Transferred league ready (a draft only its owner sees)` and the league's address, `http://127.0.0.1:3000/practice-transfer`. Next comes “The transfer's report is also in …”, with the path of `transfer-report.txt`, a file beside your `faraj_data.json` (each start replaces it): open it in Notepad to read the report at your ease. When the rest of the start is done, the window prints “The site is ready. The transfer's report again (also in …):” and the whole report once more, so it is the last thing above the cursor. No “Edge Runtime” warning and no “had an error” line is printed (step 2.301); if you see one, tell the lead. If it says instead that the export could not be brought, read the sentence in brackets: it names what was wrong (most often the path on the third line).
2. **Read the report.** It starts with `The transfer ran. The league is still unpublished: nothing was published.` Then come the lines `Made: …` (seasons, divisions, teams, people, roster places, games, results, awards and sponsors), `Already there …` and `Skipped …`, and the `Opened … seasons` line. Then what it could not place, if anything, and the names “for the founder to confirm”. [What a good report looks like](transfer-faraj-history.md#what-a-good-report-looks-like) shows one, and [When the report lists something it could not place](transfer-faraj-history.md#when-the-report-lists-something-it-could-not-place) says what to do about each kind of line. A weekly award whose name matched nobody in the season is listed too: it is kept as a note on the award (step 5 shows where).
3. **Sign in as the league's owner.** Open `http://127.0.0.1:3000/signin/made-up-people`. The page says "Be a made-up person". Press "Be …" for “Practice Owner” (the made-up owner of the practice league). It reads the code for you; choose any password of 8 or more characters. You land on "Your account", where “Practice Transfer” is under "Your leagues".
4. **Look at the league as a visitor would.** Open `http://127.0.0.1:3000/practice-transfer`. Its seasons, "Standings", "Teams" and "Schedule" are there, with a game's box score when you open a played game. The league is a draft: only you, its owner, see it.
5. **Open the awards.** On a season's home, tap "Awards". The page says "Awards." and "Each week’s awards, the newest first, then the season’s own.": each week ("Week …") with its awards and who won each, then "Season awards": the Championship with the champion team and its roster (the captain marked "(captain)"), Most Valuable Player, Scoring Leader, Playoffs MVP and Defensive Player of the Year. Where the old site's name matched nobody, it says "Name not matched" (in a league that shows full names to everyone, the old name itself shows instead). Then, as the owner, open the admin (on your account page, "Admin" beside “Practice Transfer”), tap "League settings", then "League", then "Awards". Each award is listed with a "Name" box and a "Rename" button: rename one to your league's own words, if you like, and tap "Rename". Under "Names not matched" are the old names that matched nobody, for you only, each with "Remove this name". Below, under "Awards given in …", each award of the season is listed with "Change" and "Remove"; "Give an award" gives one by hand (choose the award, its week for a weekly one, and the team or player), and "Add an award" adds one your league gives.
6. **Write your league's About page.** Still in "League settings", "League", open "Your site". It says "Your own words on your public site. Each is optional and shown as plain text, exactly as you type it." There are four boxes: "Description" (one line under the league's name on its home), "About", "Rules" and "Contact link", and a tick box "Show our contact email on the site". Type a few lines in "About" (a blank line starts a new paragraph) and tap "Save your site". It says "Saved: your site's description, About, Rules and contact." Open the public site again: "About" is now in its menu, and opens your words. A box left empty makes no page: "Rules" shows in the menu only once you write rules. The transfer has already filled “Description”, “About” and “Contact link” from the old site's intro, About text and Instagram address where the export had them (step 2.286), and the report said so under “The old site's text”: what you type here is yours, and a later run never overwrites it.
7. **Check the sponsors.** On the current season's home, near the bottom, "Sponsors" lists the old site's sponsors of that season by name, each with its tier in the old site's words; a conference's sponsor names its division. Tap "All sponsors": the page says "Sponsors." and "The businesses that support this season.". Compare the names with the old site. A sponsor's old logo is not brought (the report lists each one). Then, as the owner, in "League settings", "League", "Your site", the part "Sponsors" lists each with "Name", "Save", "Move up" or "Move down", and "Remove" (with a tick to confirm), then "Add a sponsor". Rename one and press "Save": the sponsors page shows the new name. A wrong one can be removed; a web address must start with https:// or http://.
8. **A player's totals.** On the public site, tap "Teams", a team, then one of its players. Their page shows "Season totals", with "Totals" and "Per game" rows, added up from the games. Compare one or two players with the old site: they match, games the old site scored and then ruled a forfeit included, because the practice site counts those games as the old site did (step 2.287; start it with `LOCAL_FORFEIT_NUMBERS=not-counted` to see the other answer, where a forfeit counts no numbers). Such a game's page says "Ruled a forfeit by the league; the numbers count as played", and the standings show the forfeit. The totals check in [Bringing Faraj's history over](transfer-faraj-history.md) explains every difference.

9. **An old game's play by play.** Open a played game of an old season. Under the box score, "Play by play" lists the old site's plays, a period at a time, each player named as the league shows them now (a player shown by initials shows initials). A play the old site's log could not be read is not there: the report names its game and its place in the log.

If a step is not as written here, tell the lead which step and what you saw (without names).

## What is not in yet

- **The closing list of what did not come over** (step 2.288): the report lists what it could not place, but not yet one plain list at its end of everything that stayed behind.
- **A sport without a tracker hiding the box score and statistics** (step 2.291): it does not touch Faraj, which is basketball.
- **Adding a program by hand** (stage 6), **media**, **the draft**, **brackets**, **result disputes**, and **the public “go live” button**: none is built yet.
