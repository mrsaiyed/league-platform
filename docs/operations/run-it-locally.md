# Run it locally

How to install SR Leagues on a computer, run the web app against made-up data, load the made-up database, and run the checks. Everything here uses made-up data on this computer. Nothing needs a password, a vendor account or an internet connection to the platform's services.

## What you need

- **Node.js 24** (`package.json` sets `engines` to `>=24 <25`; CI and the container image use 24 too).
- **npm**, which comes with Node.
- **Git**, to get the code.

Playwright browser checks also need Chromium, installed once with `npx playwright install chromium` (the CI workflow uses `--with-deps` on Linux).

## Install

```sh
npm ci
```

`npm ci` installs exactly what `package-lock.json` records. Use it instead of `npm install` so the versions match the team's.

## Settings

The web app reads its settings from the environment and from a file named `.env` in the repository root. `.env` is git-ignored and must never be committed.

To start, copy the example file:

```sh
cp .env.example .env
```

`.env.example` holds only made-up values, so the copy works as it is for local work. Local work needs only the lines that are not commented out: `APP_ENV`, `PUBLIC_BASE_URL` and `EMAIL_FROM` (with `LOG_LEVEL` and `TRUSTED_PROXY`, which have defaults). The database address, the sign-in service and the email key are needed only in staging and production, and the session secret and the two Stripe keys only once something uses them (finding R8); any of them given is still checked. If a setting the app needs is missing, or one given is invalid, the app refuses to start and names the setting; it never prints a value.

The web app and the worker name their database `PLATFORM_DATABASE_URL`. The live tracker's is `DATABASE_URL`. The names differ on purpose, so a settings file made for one can never point the other at its database.

Two rules to keep in mind:

- Put only made-up values in `.env` on a laptop. Real secrets belong in the hosting provider's secret store, never in a file here (`.env.example`, and T-30).
- `APP_ENV=local` (or `test`) is what makes the web app use its made-up stand-in. The stand-in refuses to run unless the public address is `localhost`, `127.0.0.1`, `[::1]` or a `.localhost` or `.test` name, so a wrong `APP_ENV` on a real server cannot hand out made-up sign-ins.

## Run the web app

```sh
npm run dev:web
```

This starts Next.js in development mode, with the address in `PUBLIC_BASE_URL` (the example uses `http://localhost:3000`). Stop it with Ctrl+C.

With `APP_ENV=local`, the web app holds made-up leagues and made-up people in memory, in the process. It opens **no database and no sign-in service**: the sign-in screens and the made-up people are described in record 031 and in the header of `apps/web/src/server/stand-in-ports.ts`. Restarting the app puts the made-up data back to its starting state.

### One made-up world you can walk through

Everything the made-up leagues hold is one set of rows in the app's memory, per league
(step 2.152, `apps/web/src/server/stand-in-world.ts`, seeded from
`apps/web/src/server/stand-in-world-seed.ts`). Every screen reads and writes the same rows
through the product's own commands, so what the admin does is what a visitor sees:

- a team added in Admin → Teams, and the players put on it, are on the public Teams page and
  the team's own page, in the schedule grid, the fixture import and the tracker;
- a schedule built and published in Admin → Schedule (or filled from a fixture file) is the
  public schedule, the home page's games and the games area's list;
- a final score, a forfeit or a box score typed in Admin → Games, or a game the tracker ends,
  changes the game's page, the home page, the standings and the statistics at once: core
  works the standings out again from the results, as on the database;
- a postponed or cancelled game says so everywhere, and a reopened one is open again;
- League settings take effect: who may score, the start page for members, how names show and
  the statistics settings for teams.

The two made-up leagues are apart: North Valley (adults, nine teams, `/north-valley`) and
Harbor City (children, three teams, `/harbor-city`), each with its own look and its own
venues. **The world is made again every time the server starts**: whatever you added is gone
after a restart, and the games' days move with the time it starts, so this week's round is
always this week, the games already played are in the past and the live game is under way.
Every league page says so in one quiet line at the foot of the page: "A made-up league on
this computer. It starts over when the app restarts."

**Open it at the `127.0.0.1` address.** The made-up world listens on this computer's
loopback address only (`127.0.0.1`), so no other computer can reach it at all, and a league
page answers only for the exact address `PUBLIC_BASE_URL` names. So:

- put `PUBLIC_BASE_URL=http://127.0.0.1:3000` in `.env` and open
  `http://127.0.0.1:3000/north-valley`;
- the preview (`node scripts/preview-web.mjs`) sets this itself: open
  `http://127.0.0.1:3210/north-valley`. There `http://localhost:3210` answers "not found"
  (404), because `localhost` is not the address `PUBLIC_BASE_URL` names;
- `http://[::1]:<port>` reaches nothing at all: the server does not listen on that address.

Before any page is looked at, the server answers only a request addressed to `localhost`,
`127.0.0.1`, `[::1]`, a name ending in `.localhost`, or the `.test` name `PUBLIC_BASE_URL`
gives, and only one not passed on by another server (no `Forwarded` or `Via` header, no
`X-Forwarded-For` or `X-Forwarded-Host` from elsewhere). Anything else gets a plain page and
nothing more. On the made-up database (`LOCAL_DATA=made-up-database`)
it listens on `127.0.0.1` only too, as everything does with `APP_ENV` local or test: the
made-up member's password is written in the code there as well.

To try it as a league's admin:

1. With `PUBLIC_BASE_URL=http://127.0.0.1:3000` in `.env`, start it with `npm run dev:web`
   and open `http://127.0.0.1:3000/north-valley`.
2. Be the made-up owner: tap "Sign in or create an account" and sign in as
   `owner@example.test` with the made-up owner's password (the list is below). You come
   back to North Valley; tap the account button (your initial at the top right, or the menu
   button on a phone) and choose the admin.
3. Teams: under "Add a team" type a name and tap "Add team". On the team's page, under
   "A new player, not in the league yet", type a first and last name and a number and tap "Add the
   person and put them on the roster"; do it again for a second player.
4. Schedule: in this week's round open "Add a game", choose the new team and another, a time
   and a court, and tap "Add game"; then tap "Publish this schedule".
5. Games: under the new game type both scores and tap "Save final score" (or tap "Fill in stats",
   type each player's points and tap "Save box score and make it final"). Then sign out
   (account button, "Sign out") and look at the home page, the team, the game, the
   standings and the statistics.

To try the whole job from an empty league: sign in as the made-up owner, open Still Waters
(`http://127.0.0.1:3000/still-waters/admin`, a league with one current season, "First
Season", and nothing in it yet; it starts already public, so a visitor can read its pages:
the screen that publishes a league is not built yet). Add the teams and their people in Admin → Teams; add rounds
and games in Admin → Schedule and publish the schedule; show the season to the public in
the season's settings; then score a game in Admin → Games (or with the tracker) and look at
the final table on the standings. It starts empty again every time the app restarts. The
whole walk, step by step with what each screen says, is [the first test](first-test.md).

### Signing in as the made-up people

To walk the product by tapping, open `http://127.0.0.1:3000/north-valley` (as above), tap "Sign in or create an account" and sign in as one of these. They exist only in the made-up world on this computer, in the app's memory: the made-up stand-in refuses to start anywhere but on this computer or a test address (`APP_ENV` must be `local` or `test`, and `PUBLIC_BASE_URL` must be this computer's own address or a `.test` name).

| Who                                                                                            | Email                      | Password                       |
| ---------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------ |
| The owner of every made-up league                                                              | `owner@example.test`       | `made-up owner password`       |
| A scheduler of North Valley                                                                    | `scheduler@example.test`   | `made-up scheduler password`   |
| A scorekeeper of North Valley                                                                  | `scorekeeper@example.test` | `made-up scorekeeper password` |
| A coach of North Valley, who also plays on a team of Harbor City                               | `coach@example.test`       | `made-up coach password`       |
| A member who plays in North Valley and Harbor City (and in a draft league they cannot see yet) | `member@example.test`      | `made-up member password`      |

The list is in `apps/web/src/server/stand-in-sign-ins.ts`. The account button at the top right of every league page then leads to the admin, the games to score, the account page and signing out. The session cookies of `apps/web/src/server/stand-in-cast.ts` still work too, for the made-up people with no password.

To switch from one made-up person to another, tap the account button, tap "Sign out", then "Sign in or create an account" and sign in as the next person. Signing in again on the same device also ends the session it had before.

These passwords work on the made-up stand-in only. With `LOCAL_DATA=made-up-database` (below) only the made-up member (`member@example.test`) has a password; the made-up database's own people can be given one through "Create an account" with their address, reading the code as below.

### Be a made-up person without typing anything

Open `http://127.0.0.1:3000/signin/made-up-people` (step 2.96). It lists the made-up people, with what each is in which league, and a button for each: "Be Olive Owner" signs this browser in and opens the front page; "Open North Valley League as Olive Owner" signs in and opens that league's admin (or its home, for a coach or a player). On `LOCAL_DATA=made-up-database` it lists the seed leagues' owners and staff (`owner@lakeside.example.test` and the others): none of them has a password, so the button asks for a code, reads it for you and takes you to "Choose your password"; choose any password of 8 or more characters and you are signed in. It is an ordinary sign-in on the made-up sign-in service, the same as typing the password or the code yourself.

### Read an emailed code or link

No email ever leaves this computer (T-140). Every email the app sends to a made-up address (ending in `.test`, `.example`, `.invalid` or `.localhost`, or at `example.com`, `example.net` or `example.org` or a name under them) is kept in `.local/captured-email/` in the working folder (git-ignored) and shown, newest first, on `http://127.0.0.1:3000/signin/kept-emails`: who it was to, its subject, its code on a line of its own, and its links to this site, which you can follow. So to create a new account, or to sign in as a seed person on the made-up database: tap "Create an account", type the address, tap "Email me a code", open the kept emails' page in another tab, copy the code, and type it in. An email to any other address is not kept and cannot be read. Delete the folder whenever you like; it is made again.

Both pages exist only with `APP_ENV` local or test, and only for a request made on this computer. Anywhere else they, and the button's form, answer "not found", as an address that does not exist (they are answered by the same route as one); no page links to them. A browser test signs in as a seed person on the made-up database the same way (`tests/browser/kept-emails-test.mjs`): it asks for a code on `/signup`, reads it from `li[data-kept-email="<address>"] code[data-code]` on `/signin/kept-emails`, types it on `/signup/code` and a password on `/signup/password`.

To run it on the made-up database instead, put `LOCAL_DATA=made-up-database` in `.env` (local and test only). The app then builds a database in memory when it starts, with every migration and the two seed leagues, loaded as `npm run seed` loads them (below), and reads leagues, signed-in people and what they hold from it. To have the demo-shaped league there too (`/larkvale`: its districts, schools, weeks, results and the tracked school's season, step 2.59), also put `LOCAL_DEMO_LEAGUE=on` in `.env`; it adds about 13 seconds at start, so it is off unless asked. Each seed league's season is already under way: in each division one game was played a week ago, with its final score, and one is a week from today, and the first division's two teams played again three days ago at the league's venue, scored live through the tracker, so `/lakeside` and `/maple-street` show a home page, a schedule and standings, read from that database (step 2.93 part 2, record 069). Sign-in still uses the stand-in's screens; the stand-in's made-up people do not exist there. The areas not yet moved onto the database (step 2.93, records 055 and 069) show an error page; Admin → Teams, its teams, rosters and league list of people, has moved (step 2.93 part 5). It too opens no address and is gone when the app stops.

To look at a source export brought over (step 2.260), also put `LOCAL_SOURCE_EXPORT=<path to the export>` in `.env` or in the window (local and test only, and only with `LOCAL_DATA=made-up-database`; the app refuses to start otherwise). The path is the hand-over's single file, `faraj_data.json`, wherever it lies (a Windows path in Temp works), or a folder holding one `<table>.json` per table; on Windows a Windows path, quoted or not. At start the app makes a draft league `/practice-transfer`, runs the same transfer as `npm run transfer:source -- --apply` into it and prints its report, then sets each season's rules, works out its standings and opens it. It also writes the report to `transfer-report.txt` beside the export file (inside the folder, for a folder), replacing the last start's, prints that file's path, and prints the report once more when the rest of the start is done (step 2.301). No “Edge Runtime” warning is printed: `instrumentation.ts` reaches the app's start only when Next.js runs it on Node.js (`instrumentation-node.ts`). Sign in as its owner, `owner@practice-transfer.example.test`, on the made-up people page. [Bringing Faraj's history over](transfer-faraj-history.md), step 1, gives the PowerShell lines.

To see the first made-up league (`/north-valley`) under another design, put `LOCAL_DESIGN=<name>` in `.env` (local and test only; the app refuses to start with it anywhere else, and with a name it does not know). The names are the starting designs (`crest`, `crest-light`, `midnight-gold`, `clean-court`) and `pine`, a made-up green league's design kept for pictures and tests. `node scripts/shots.mjs --design=<name>` takes pictures of that league's pages under a design this way (the script's own first lines say how).

To build and run the production build locally:

```sh
npm run build:web
npm run start:web
```

`build:web` needs no settings. `start:web` reads `.env` like `dev:web` does.

## Load the made-up database

```sh
npm run seed
```

This applies every migration (see [applying migrations](apply-migrations.md)) to a local PGlite database in `.local/seed-db`, then loads three made-up leagues (step 2.59, T-195):

- **Lakeside Hoops League and Maple Street Rec League**, each with its season under way (a game played a week ago in each division, with its box score, and one a week from today), a venue, and one game scored live through the tracker three days ago.
- **Larkvale Charter Athletic Association** (`/larkvale`), shaped like the demo league (P9 §3): one program, a past 2025–26 season of ten weeks, four districts of six schools, every game final. Its 120 games come from `supabase/seed/demo-league/fixtures.csv` through the fixture import, put into their weeks with the schedule builder's commands, and one school's ten games from a made-up tracker backup through the transfer below, with every line compared. Every other school's players' statistics are for staff only. The file doubles as the template for real results: its `README.md` says how to fill it, and who is listed.

All their email addresses end in `example.test`, and every name in them is made up. It takes some seconds. The command is safe to run again: a league already there is reported as such. A league that was only half loaded is refused on a rerun, so it is never reported as complete; so is a database seeded before step 2.59, which has no tracked games: the command then says, in one sentence, which folder to delete and what to run again.

To keep the database in another folder, pass the folder after `--`:

```sh
npm run seed -- path/to/folder
```

Nothing in the web app reads `.local/seed-db`: its local mode uses its own in-memory stand-in, or with `LOCAL_DATA=made-up-database` a fresh database in memory loaded the same way (above). The seeded folder is for the database tests and the tracker transfer (record 048).

The seed script opens a folder on this computer, never a network address (T-201).

## Bring tracker games into the made-up database

```sh
npm run transfer:tracker -- --backup <folder> --league <short name> --season <season> --as <email>
```

This brings the games the old live tracker recorded into one league and season of the local database (step 2.58), through the product's own commands. `--backup` is a folder that `npm run stats:copy -- --to <folder>` wrote; the backup is read from a working copy (`--work`, by default `.local/transfer-work`; with `--hosted` the system's temporary folder, and a `--backup` or `--work` inside this project is refused, as is `league:structure --hosted --from` a file inside it), never changed. `--as` is the email of the league's owner or of an admin for the whole league, whom the transfer acts as; anyone else (another league's admin included) is refused before the backup is read or any plan is shown. `--db` names another database folder than `.local/seed-db`.

Without `--run` it only shows the plan and changes nothing: which teams and players it found here, which players it will add with their numbers, and for each game whether it will be transferred, is already here, is not ended in the tracker yet, or has a problem (with what to put right). A game the tracker ended that cannot be found in the season's schedule is a problem, so nothing is left behind unnoticed. The run starts only when no game has a problem. With `--run` it carries the plan out, then checks that every game is final with the tracker's score and that every box score line matches. Only the tracked team's players are added. The other side of each game comes in as that team's totals: no person is made for its players and no name or number of theirs is kept; `--with-opponents` makes them people instead, for a league that holds the other side's rosters (F-12, S-202). A tracked-team player who cannot be added (no first and last name, say: F-13) is listed under a warning even when no game names them; put them on the roster by hand and run it again. The command ends with exit code 0 only when the plan had no problem, the run went through and every one of the tracked team's players was brought over.

It is safe to run again: a game already brought over is only compared, and a run that was stopped part-way carries on where it was (a person it had added but not yet put on their team is put on it, not added twice).

It finds the season's published games whether the season is shown to visitors or not (T-884). It opens a database folder on this computer and refuses anything that reads as a network address (T-201); with `--hosted` instead it goes to a hosted database exactly as `transfer:source --hosted` does (T-883, [the association demo](association-demo.md)), and so does `npm run league:structure`. Use it on made-up backups: a backup of the live tracker holds real people's names, and bringing one over waits for the founder.

## Play a whole made-up season with one command

```sh
npm run simulate
```

**What it is for.** It makes a made-up league from nothing and plays its whole season to the final tables, using the product's own buttons behind the scenes, the same ones a league's admin and scorekeepers use: it adds the teams and their players, brings in the schedule, puts the games into weeks, publishes the schedule, types in final scores, scores a few games play by play as the tracker does, and loses some games the way a real season does (postponed and played later, postponed and still waiting, cancelled, cancelled by mistake and put back, forfeited, and one score typed the wrong way round and then corrected). One tracked game is level after four periods and won in overtime. Then it checks its own work and prints a report. It is a way to see that a league of any size works from start to end, without waiting a season. Every name in it is invented, and the same `--seed` number always makes the same league.

**Four ways to run it:**

| What you want                                 | Type this                                                              | About     |
| --------------------------------------------- | ---------------------------------------------------------------------- | --------- |
| A small one, to try it                        | `npm run simulate`                                                     | 5 seconds |
| A league like yours: 8 teams, each plays all  | `npm run simulate -- --teams 8 --rounds 7 --tracked 2`                 | 6 seconds |
| 24 schools in 4 districts, 10 weeks           | `npm run simulate -- --teams 24 --divisions 4 --rounds 10 --tracked 6` | 15 s      |
| 60 teams in 6 divisions, 10 weeks (300 games) | `npm run simulate:large`                                               | 65 s      |

`--teams` is how many teams, `--divisions` how many divisions they are split into, `--rounds` how many game weeks, `--tracked` how many games are scored play by play, and `--seed` any number, to get a different made-up league.

**What the report says.** The first lines say how big the league is and how many games were called off or changed. Then eleven checks, each `ok` or `FAIL`. **What they are held against:** the simulator's own plan, what it meant to happen (every game's score, which games were called off and how, every basket and foul of the games scored play by play). The checks work the season out again from that plan with their own plain sums, which use nothing of the product's standings or statistics, and compare the answer with what the product saved and what its pages read. So a product that saved a wrong score, counted a result to the wrong team or put two teams in the wrong order would fail, by name:

- `final-scores`: every game is saved as planned: played or corrected at the planned score, a forfeit at the league's forfeit score against the side that forfeited, a cancelled or still-waiting game with no result. A wrong game is named.
- `schedule`: every game is saved once, between the planned home and away teams, in its planned week (round), on its planned day and start time and in its planned division, and the public schedule shows it the same way; a postponed game still waiting keeps the day it had, as the product keeps it; a saved game the plan does not have is named too.
- `standings`: every team's line (games, wins, losses, ties, points for and against; points too in a table ranked by points) and every place in the table, teams level on their record included: those are put in order by the season's own tiebreakers as the spec words them (head-to-head among the level teams, then point difference, then points scored; teams still level after a split start again among themselves). Teams nothing separates may come in either order; the report counts them.
- `box-scores`: in every game scored play by play, each player's points and fouls.
- `player-totals`: each player's games and points in the season's statistics.
- `games-played`, `called-off` (each called-off game ended as planned, the corrected one corrected once) and `overtime` (the overtime game counted as overtime).
- `wins-equal-losses`, `points-balance` and `tracked-points` only check that the product agrees with itself; they are cheap but prove little alone.

The pages test (`apps/web/src/server/simulated-league-pages.test.ts`) holds what the pages show against the same plan: the standings page row by row, the schedule (every game once, in its week, on its day), five game pages, one team's results, the box scores and the statistics page.

**What the checks do not cover yet:** the leaders' cards and their ranking rules (minimum games, averages), minutes played, streaks, seeds, the "why this team is ahead" notes, coin flips (the simulator records none), ties (its games never end level), standings adjustments, and a table ranked by points (the simulator's league ranks by win percentage, though the check can work out either).

Then the final tables, `All 11 checks hold.` when all is well, and a last line saying how long each part took. If any check fails, the command says which one and ends with an error.

**Seeing the league in your browser.** Start the web app with the size you want, written the same way as above, in one line:

```sh
LOCAL_DATA=made-up-database LOCAL_SIMULATED_LEAGUE="--teams 24 --divisions 4 --rounds 10 --tracked 6 --seed 7" PUBLIC_BASE_URL=http://127.0.0.1:3000 npm run dev:web
```

(`LOCAL_SIMULATED_LEAGUE=on` gives a small league: 8 teams, one division, 7 weeks, 2 games scored play by play. You can also put the two settings in `.env` instead of typing them each time, and add `LOCAL_DEMO_LEAGUE=on` to have the demo league as well.)

While it starts, the window you typed in prints two lines: first `Playing a simulated league at start: 24 teams in 4 division(s), …`, and when it is done `Simulated league ready: Simulated Made-up League, 120 games, all 11 checks hold, at http://127.0.0.1:3000/simulated (start took … s)`. Then open **http://127.0.0.1:3000/simulated** in your browser (the `127.0.0.1` address, as for every made-up league above: the page answers only for the address `PUBLIC_BASE_URL` names, which is why the line above sets it): the home page, schedule, standings, statistics, every team and every game are there. To see it as the league's owner, open **http://127.0.0.1:3000/signin/made-up-people** and press **Open Simulated Made-up League as Sim Owner**; the first time, it asks you to choose a password (any made-up one of 8 letters or more), then takes you to the league's admin.

Two things to know. The league is made fresh every time the app starts, so nothing you change in it is kept after you stop the app. And above 30 teams the start takes about a minute (the first line says so); the page answers once the second line has printed. If the size cannot be played (for example 3 teams in 2 divisions), the app does not start and says in one sentence what was wrong, with an example that works.

## Make a league

```sh
npm run league:make -- --name "Made-up Hoops" --short-name made-up-hoops --city Springfield --contact-email hello@example.test --owner-email owner@example.test --as you@example.test
```

This makes a league in draft, with its first season as the current one, in one step through the product's own commands (step 2.125, [record 057](../architecture/decisions/057-making-a-league-from-this-computer.md)). It is how we put a league on the platform until self-serve sign-up exists (P3 §8). Anything not given is asked for. **Who plays** (adults, under-18s or both) is left out of the example on purpose, so it is always answered when asked: it decides how players' names are shown and whether the league finder lists the league, and there is no screen to change it afterwards yet. The sport (basketball), the time zone (this computer's; a named zone such as America/Chicago, never an offset or an abbreviation) and the first season's name (from today's date in the league's time zone, such as "Fall 2026" or "Winter 2026–2027") have suggestions; the season's start and end dates (`--season-starts`, `--season-ends`, YYYY-MM-DD) may be left out. `--listed yes` or `--listed no` chooses whether the league finder lists it; otherwise adult leagues are listed and leagues with under-18s are not. `--design` names the starting design its site opens in (crest, crest-light, midnight-gold or clean-court; left out, crest, the first starting design), and `--main-color`, `--accent-color` and `--highlight-color` (each `#rrggbb`, each optional) replace that design's own: the league gets it as its site's first published version, in the same step (step 2.187, [record 073](../architecture/decisions/073-a-leagues-design-on-the-database.md)). `--as` is your own email, as our staff. The owner needs no account: one is made for their email, and it becomes theirs when they first sign in with it.

It shows everything it will make, and where, and makes nothing unless you type `yes` at a terminal. Where: on this computer, in `--db <folder>` if given, otherwise the local test database in `.local/seed-db`, even when hosted settings are in the environment or `.env` (it says it is not using them). A short name another league holds, or a database that is not at this code's migrations (none applied, behind or ahead), makes nothing. If the league is refused, the accounts the run made are removed again, and it says so.

A hosted database needs `--hosted`, a person at a terminal, two logins given for that one command, and the league's short name typed as the answer: follow [make a league on a real database](make-a-league.md), and only for the test copy, in a session the founder started (T-201).

## Checks

These are the commands to run before a change is committed.

| Command                | What it checks                                                                                                                                                                                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`        | The structure rules: which imports are allowed (T-21), `index.ts` use (T-22), league names and addresses (T-27, T-34), where SQL is written, secrets kept out of the browser (T-30), and the migration safety rule (T-183). It also checks the offline example. |
| `npm run typecheck`    | The TypeScript compiler, strict mode, over every workspace and the web app (record 041).                                                                                                                                                                        |
| `npm run test:units`   | Vitest: the unit and database tests of the new code. Database tests run on PGlite.                                                                                                                                                                              |
| `npm test`             | The older `node --test` suites in `tests/`. Runs a small preparation step first.                                                                                                                                                                                |
| `npm run test:web`     | Builds the web app, starts it on the stand-in, and checks its pages, refusals and security headers. Takes a minute or two.                                                                                                                                      |
| `npm run format:check` | Prettier, read-only. `npm run format` fixes the formatting.                                                                                                                                                                                                     |
| `npm run verify`       | All of the above except the browser checks, plus the demo build. This is the gate.                                                                                                                                                                              |

To run one test file with Vitest, pass its path:

```sh
npx vitest run packages/database/src/migrations/run-migrations.test.ts
```

### Browser checks

These drive a real browser and need Chromium installed (see "What you need"):

```sh
npm run test:browser
npm run test:varsity:browser
npm run test:stats:browser
npm run test:pages:browser
npm run test:web:browser
```

CI runs them after `npm run verify`.

### The test copy's start, on this computer

`npm run test:web:browser` includes `tests/browser/test-copy-test.mjs`, which starts the built web app exactly as the online test copy starts (`APP_ENV=staging`), with nothing standing in but the world outside: the made-up seed database served as a PostgreSQL server on this computer, and a fake of the sign-in service. It signs a new person up and in, checks the health check and the "do not index" marks, and that production still refuses. To run it alone after a build: `node tests/browser/test-copy-test.mjs --no-build`. It never needs a real key or address, and none should be given ([record 082](../architecture/decisions/082-how-the-test-copy-starts.md)).

## Schema types

After adding a migration, regenerate the typed description of the schema:

```sh
npm run db:types
```

It reads the migrations back from a database and rewrites `packages/database/src/db/schema-types.ts`. A test fails if the checked-in file has drifted from the migrations (record 009).

## The live stat tracker

The tracker is a separate program with its own settings (the second part of `.env.example`):

```sh
npm run dev:stats
```

Open `http://127.0.0.1:4180`. Without `DATABASE_URL`, it saves to embedded PostgreSQL in `.local/live-stats/` on this computer. `npm run stats:db-check` and `npm run stats:copy` work with a Supabase connection string in `.env`; they are covered in `docs/operations/live-stats-hosting.md`.

## What not to do

- Do not put a real connection string, password or key in `.env` for local work.
- Do not point `PLATFORM_DATABASE_URL` or `DATABASE_URL` at a production database. Real people's data is only in production, and nothing on a laptop should reach it (T-13, T-201).
- Do not commit `.env`, `.local/` or any `.env.*` file except `.env.example`. Git ignores them, but check `git status` before committing.

## If something does not start

- A `ConfigError` names each missing or invalid setting. Fix that line in `.env`; the message never shows a value.
- If `npm run dev:web` fails with a stand-in refusal, check that `PUBLIC_BASE_URL` uses `127.0.0.1` (or `localhost`) and that `APP_ENV` is `local`. If a league page answers "not found", check that the address in the browser is exactly the one `PUBLIC_BASE_URL` names.
- In staging or production, a start-up that cannot use the database says which of three things it is. "The database's certificate was not accepted": set `PLATFORM_DATABASE_CA` to the database's own certificate, as the path of its file or as its text (for Supabase, the file on the project's database settings page). "The database refused the password or login" (the worker: "refused the login"): the user name or password in `PLATFORM_DATABASE_URL` is wrong. "The database could not be reached": the address or port is wrong, or the database is not running. None of them prints the address, the password or the certificate (record 100).
- If a test fails only on one run, run `npm run test:units` again on its own. Database tests can be slow on a busy machine; they use long timeouts on purpose.

Related: [applying migrations](apply-migrations.md), [verification](verification.md), and the decisions in `docs/architecture/decisions/` (records 041 to 048 cover the stack this guide uses).
