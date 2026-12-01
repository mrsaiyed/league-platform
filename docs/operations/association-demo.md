# Getting the association demo ready

This is the sitting where you build the demo league for the association (step 2.271): a league of the school kind, its districts and member schools, and Al-Hadi's games from the tracker, so the association sees what every school would have if it was offered through us. You do it yourself, at your own computer. Nothing here publishes anything: the league stays unpublished until you publish it.

You do it on **the test copy** (the hosted database the test copy's website reads), the same way as Faraj's history ([Bringing Faraj's history over](transfer-faraj-history.md), section 2): every terminal command below takes `--hosted`, so what it makes is in that website at once, to look at and, after the school's yes, to show. Read “What does not work yet” at the end before you plan the sitting.

## The hard limits (read these first)

- **Al-Hadi's players are children.** Their names are shown as first name and last initial (like “Jordan E.”), never in full.
- **The tracker's Supabase project is the live one.** No AI session and no build ever connects to it. Only you make its backup, at your own computer.
- **Nothing real goes into this project's folder.** The structure file (the real school and district names) and the tracker backup stay in folders of your own **outside** this project's folder. Never put them in the repository and never give them to an AI session. Every test and every builder uses the made-up association, Larkvale.
- **Showing the demo is your act, after the school's written yes.** Until then, nobody else sees it.

## What you need

1. **The structure file**: a small text file you write yourself, for example `C:\Users\you\association\districts-and-schools.json`. Its exact shape is below.
2. **Al-Hadi's backup**: a folder you make from the tracker with `npm run stats:copy` (below), for example `C:\Users\you\alhadi-backup`.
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

## Where it runs: one terminal window on the test copy

The commands carry the test copy's two logins and its certificate file for that window only, so they are never left set for anything else. Download the certificate from the test copy's project in the Supabase dashboard (its database settings, "SSL configuration", "Download certificate") and save it in this project's folder as `staging-ca.crt`.

**Make Al-Hadi's backup first, in a window of its own** (step 4 says how), and close that window. Then **open a new PowerShell window for the sitting, in this project's folder**, start nothing else in it, and type the two addresses hidden (stars show):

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

Without `--apply` (or `--run`) a command only shows its plan. With it, it first shows where it goes, the plan and the league as that database holds it, then waits for you to type the league's short name: check that the Supabase project named is the test copy's and never the one in `supabase/site.json` (the tracker's), then type it. Anything else (even "yes") changes nothing; Ctrl+C stops it and changes nothing. If it refuses before it starts (the tracker's own project, an address kept in `.env`, no certificate, not at a terminal), it opens nothing and says why: what to do is in the Faraj page, "When it refuses before it starts".

## The steps

### 1. Make the league of the school kind

Make it on the test copy with `npm run league:make -- --hosted`, exactly as in [Making a league](make-a-league.md) (its practice run on the test copy), with `--who-plays under-18s`. Then sign in to the test copy's website as the owner and open the league's admin home: the set-up starts with "What kind of league is it?". Choose "School league". On "Who plays?" choose "Under-18s". On "How many districts?" press "Skip this question": the structure file brings the districts. (Until a change on its way lands, that button still reads "Skip".)

### 2. Load the districts and schools from your file

In the sitting's window:

```powershell
npm run league:structure -- --hosted --from $HOME\association\districts-and-schools.json --league <short name> --as owner@example.test
npm run league:structure -- --hosted --from $HOME\association\districts-and-schools.json --league <short name> --as owner@example.test --apply
```

The first line changes nothing: it lists each district and school with “would make” or “already there”. The second shows that list again under “What --apply will make”, the league as the test copy holds it, and the Supabase project, then asks for the league's short name; typed, it makes them and ends with “Made 2 districts and 5 schools.” (your numbers) and “Everything in the file is in the league.” Run the second line again and it makes nothing: everything is “already there”. That is how you know it is complete.

### 3. Put Al-Hadi's games in the schedule

In the league's admin, open the schedule, then "Import fixtures from a spreadsheet": a spreadsheet saved as CSV with one row per Al-Hadi game (date, home team, away team, time), the team names as in your structure file. Then "Publish this schedule". The season does not need to be shown to visitors for the transfer to find its games: show it when you are ready (League settings, the season); the league itself stays unpublished either way.

### 4. Bring Al-Hadi's games from the tracker

Make the backup yourself, before the sitting, in a window of its own (never the sitting's window), into a folder of your own outside this project:

```powershell
npm run stats:copy -- --from DATABASE_URL --to $HOME\alhadi-backup --yes
```

Then, in the sitting's window, bring it over, first as a dry run:

```powershell
npm run transfer:tracker -- --hosted --backup $HOME\alhadi-backup --league <short name> --season <season> --as owner@example.test
npm run transfer:tracker -- --hosted --backup $HOME\alhadi-backup --league <short name> --season <season> --as owner@example.test --run
```

The dry run lists the teams it found, the players it will add with their numbers, and each game with “Transfer” or a problem. It ends with a line like “4 games to transfer, 0 already here, 0 not transferred, 0 games with a problem.” Only go on with `--run` when that last number is 0. With `--run` it shows the same plan under “What --run will do”, the league and the Supabase project, then asks for the league's short name. The other schools' players are not brought: those games show only that school's totals.

### 5. Check it, team by team

- **The school that keeps statistics (Al-Hadi's)**: its schedule, every result, its place in the table, its roster with the season's numbers, and each game's box score. Names show as first name and last initial.
- **A school that does not keep statistics** (every other one): it still has its schedule, its results and its place in the table, with no players and no box score.
- **A placeholder with no games**: it is in its district and in the table, with nothing played.
- **How a school turns statistics on**: the switch the design calls “keeps statistics” (Admin, Teams, the school) is designed but not built yet (see the end). Today any game can still be scored live or have its box score filled in, and then that school's numbers show.

### 6. The notice and the names

In League settings:

- "The notice on public pages": write “Unofficial demo, not run by the association” (your own words). It shows at the top of every public page.
- "Hide from search engines": on. A league with children in it is never shown by search engines anyway.
- "Names on public pages": leave children as first name and last initial, and never switch on "Children's full names".

## The practice run

The whole chain is practised on the made-up association, Larkvale, and a made-up backup, by one test. In this project's folder:

```powershell
npx vitest run packages/database/src/transfers/association-demo.test.ts
```

It makes a league, chooses the school kind, loads the districts and schools from a made-up file outside the project, puts one school's games in the schedule and publishes it, and, with the season not shown to visitors, brings that school's four games from a made-up backup. It then checks that the school has its full season (every game final, its players, its box score lines) and that every other school is a placeholder (in its district and the table, with no players and no lines). It should end with “2 passed”. It runs on a database in memory; the `--hosted` way of `league:structure` is tested on a throw-away database server on this computer, and of `transfer:tracker` only up to reading the backup (`tests/real-postgres/structure-tracker-hosted.test.ts`).

## What does not work yet

- **Not yet run on the test copy itself.** The `--hosted` way is tested on made-up databases on this computer only; your sitting is its first run on the test copy. The whole tracker transfer with a backup has been run on a database in memory, not yet on a hosted one.
- **The “keeps statistics” switch** (S-237) is designed in [League types and presets](../design/league-types-and-presets.md), section 3, but not built.
- **The school kind cannot be chosen at the terminal**: only the set-up screens choose it.
