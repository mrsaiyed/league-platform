# Bringing Faraj's history over

This is the sitting where Faraj's past seasons, teams, players and games come into the platform (step 2.258). You do it yourself, at your own computer. It takes about half an hour the first time. Nothing here is ever published by the transfer: the league stays unpublished until you publish it.

You do it three times, in this order, and only go on when the one before went well:

1. **Practice** on your own computer (a database folder on it, nothing on the internet).
2. **The test copy** (the practice Supabase project that holds only made-up data).
3. **The real database**, when the time comes.

## What you need

- **Faraj's export**: the folder (or the single `hand_over.json` file) the old site gives you. Keep it on your computer, in a folder of your own **outside** this project's folder. Never put it in the repository and never give it to an AI session: it holds real people's names.
- **A league to put it in**, made with `npm run league:make` and not published (see [Making a league](make-a-league.md)). Its short name is what you type below. The transfer only goes into a league that is empty, or that only an earlier run of this same transfer has filled.
- **The email of the league's owner** (or an admin): the transfer acts as that account.
- For the test copy and the real database: the **two logins** and **the certificate file**, exactly as for making the league ([Making a league](make-a-league.md), "the founder types, at their own terminal"). You type the two addresses yourself, hidden; they never go in a file, in chat, or in a command an AI session runs.

## 1. Practice on your own computer

```bash
npm run seed
npm run league:make
npm run transfer:source -- --from ~/faraj-export --league faraj-practice --as owner@example.test
npm run transfer:source -- --from ~/faraj-export --league faraj-practice --as owner@example.test --apply
npm run check:source-totals -- --from ~/faraj-export --league faraj-practice
```

Use your own folder and the short name and email you chose. The first transfer line is a dry run: it changes nothing and says what it would make. The second makes it. The last line checks the totals.

## 2. The test copy, then 3. the real database

The same three commands, with `--hosted` and the two logins typed hidden first (on a Mac; on Windows use the PowerShell lines in [Making a league](make-a-league.md) with the commands below):

```bash
read -rs MIGRATION_DATABASE_URL; echo; read -rs PLATFORM_DATABASE_URL; echo
export MIGRATION_DATABASE_URL PLATFORM_DATABASE_URL MIGRATION_DATABASE_CA=./staging-ca.crt
npm run transfer:source -- --hosted --from ~/faraj-export --league faraj --as owner@example.test
npm run transfer:source -- --hosted --from ~/faraj-export --league faraj --as owner@example.test --apply
npm run check:source-totals -- --hosted --from ~/faraj-export --league faraj
unset MIGRATION_DATABASE_URL PLATFORM_DATABASE_URL MIGRATION_DATABASE_CA
```

With `--apply` it first shows where it is going, then waits:

```text
League: faraj
Database: the database postgres on db.abcdefghijklmnopqrst.supabase.co:5432, Supabase project abcdefghijklmnopqrst, NOT on this computer: a hosted database; ...
Supabase project: abcdefghijklmnopqrst
Check that reference against the test copy’s project in the Supabase dashboard, and that it is not the one in supabase/site.json, before you answer.
This changes a hosted database. To go ahead, type the league short name shown above:
```

Check the project is the one you mean, then type the short name and press Enter. Anything else (even "yes") changes nothing.

It refuses, with nothing opened, and says why: the Al-Hadi tracker's own project, an address kept in the `.env` file, a connection without its certificate checked, a run with nobody at the terminal, and an automatic run (CI). It refuses a league that is published, or that has teams, people or seasons it did not make itself: make a new league for it.

## What a good report looks like

A made-up example:

```text
The transfer ran. The league is still unpublished: nothing was published.
Made: 2 seasons, 2 divisions, 4 teams, 5 people, 6 roster places, 4 games and 3 results.
Already there from an earlier run, left as they are: 0 seasons, 0 divisions, 0 teams, 0 people, 0 roster places, 0 games and 0 results.
Skipped, because what they need was not made: 0 seasons, 0 divisions, 0 teams, 0 people, 0 roster places, 0 games and 0 results.

Everything was placed.

For the founder to confirm (linked by the source’s own person id):
- One person in several seasons: Ada Test (Fall 2025), Ada Test (Spring 2026).
- No two different people share a name.
```

Read the "For the founder to confirm" lines: check each person really is one person. Run `--apply` again and every number moves to "Already there": that is how you know it is complete. The totals check should end with "Everything matches: no difference." or "Every difference is explained by something the transfer listed as not placed."

## When the report lists something it could not place

Each line says what happened; most need nothing from you. What to do:

- **is registered … but on no team**: the old site had them signed up without a team. Add them to a team later if they played.
- **has one word for a name**: add that person by hand with a first and last name, then enter their games' numbers if they matter.
- **The captain of … matches no player**: pick the captain in the team's page.
- **is a second team of one club**: nothing; it starts as a team of its own.
- **number … is not one the platform takes**: give them a number in the roster if you want one.
- **The statistic column … has no column here** or **is kept … but the league's seasons do not show it**: change "Statistics kept" in the season's settings if you want it shown.
- **a value … is not a whole number in range**, **has a game line for a team they are not on**, **is marked as not playing but has numbers**: check that game's box score on the old site; correct it by hand if it matters.
- **has no day, nor any game of its week**: that game was not brought; add it by hand if it was played.
- **is a forfeit with … statistic values** or **with the score …**: nothing; a forfeit keeps no score or numbers here.
- **season totals typed in by hand were not brought**: nothing; the platform counts totals from the games.
- **is not brought by this transfer: it waits for a later step**: nothing now (awards, sponsors, photos and the like come later).
- **The platform refused these, or left them out**: each line names the season, team, person or game and why (a name or number already taken, a tie the rules do not allow). Fix the thing it names in the league, or in a copy of the export, and run `--apply` again.

The totals check lists "Differences nothing explains": stop there, do not publish, and ask for help with that report (copy the lines; they hold names, so send them only to someone you trust).

## If it stops halfway

Nothing is lost and nothing is published. Run the same `--apply` command again: it finds everything the first run made ("Already there") and carries on from where it stopped. If it says the league was published while it ran, it stopped on purpose (the transfer only goes into an unpublished league): ask for help before going on. If it stops again with "Something unexpected went wrong", stop and ask for help; do not delete anything.
