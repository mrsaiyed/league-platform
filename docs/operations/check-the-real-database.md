# Checking the real database

`npm run check:real-database` runs the supervised session's database checks (step 2.93's
line, step 2.208) that need only a database. It names no person and leaves nothing on a
hosted database: there it connects only as the app's own login, runs only the cases marked
safe there, and every row it makes is made inside a transaction that is rolled back (T-643).

## On this computer

```bash
node scripts/real-postgres.mjs start     # a throw-away PostgreSQL, made-up data only
npm run check:real-database
node scripts/real-postgres.mjs stop      # removes it and everything in it
```

Here it also runs the cases that use the tables' owner or commit made-up leagues: two
leagues with a row in every league table (the fence cases, which first ask the owner that
the other league's row is there), two sessions at the same moment, the bin's nightly
emptying, the owner's TRUNCATE in a rolled-back transaction, and four races of the app's
own commands, each side on a pool of its own (two publishes of one schedule, the same tap
twice, a take-over while the first scorer sends, in each order, two results for one game); a
race whose two sides did not meet inside their transactions fails as "did not race". It removes everything it
committed at the end; the last case, `everything-this-run-committed-is-removed-at-the-end`,
names anything it could not. Every row a run commits carries one fixed prefix (`rdbchk`)
before the run's own word. Stopped with Ctrl-C (or SIGTERM), a run closes its connections,
removes what it committed and says so. A run killed outright leaves its rows: the next run
here removes whatever carries the prefix first and says so in one line, and the last case
names anything with the prefix still there, whichever run left it (T-644).

Another throw-away server (one started with `node scripts/real-postgres.mjs start --folder
<folder>`) is checked with `-- --folder <folder>`, a folder of its own inside `.local`, never
with `--hosted`. `npm run rehearse:restore` checks the restored copy this way
([restore the database](restore-the-database.md), step 2.210).

## On a hosted database, at the founder's terminal

Only a person at a terminal, under the same guard and rules as `npm run league:make --
--hosted`: `MIGRATION_DATABASE_URL` and `PLATFORM_DATABASE_URL` given for this one command,
each passing the tracker's database guard, the certificate checked. Only the app's login
(`PLATFORM_DATABASE_URL`) is opened; the owner's address is checked by the guard, never used.

```bash
MIGRATION_DATABASE_URL=… PLATFORM_DATABASE_URL=… npm run check:real-database -- --hosted
```

It says where it connects and asks you to type `check`. Anything else runs nothing. Never
on the Al-Hadi tracker's project; the guard refuses it.

## What each line means

- `PASS name`: the database answered as expected.
- `FAIL name: saw …`: it did not; `saw` is what it answered (or `error` and a short code,
  never a message). A case on the list of known gaps that answers anything but today's
  answer fails too, and one that passes says "gap closed: take it off the list".
- `GAP name: closed by step N`: a fault already planned for step N, seen exactly as today
  (the list is `scripts/check-real-database-gaps.mjs`, T-642). It fails the exit code only
  with `-- --strict`.
- `NOT RUN name: …`: commits made-up rows or needs the tables' owner, so it runs on this
  computer only (a known gap says its step).
- Each line is printed as its case ends; a race waits at most 10 seconds and each
  statement 20, so a hang fails by name. The last line counts the cases. Exit code 0: every
  case that ran passed (known gaps aside); 1: one failed; 2: it could not start or connect.

Today five cases are known gaps: the four "removed while added" pairs (step 2.230) and
`activity-log-cannot-be-emptied-by-the-tables-owner` (step 2.231).

## What stays for the session

These need a browser, the host's cache or Supabase itself, and are checked by hand:

- the pages a person sees (the "First L." pages, step 2.96's byte-for-byte pages);
- what the host's cache keeps and clears;
- Supabase's own settings: whether its fence is forced, its pool, its logins, and
  migration 0020 over a copy holding leagues;
- the four races of the app's commands on a hosted database: they commit made-up
  leagues, so they run on this computer only (T-641).
