# Checking the real database

`npm run check:real-database` runs the supervised session's database checks (step 2.93's
line, step 2.208) that need only a database. It names no person and leaves nothing on a
hosted database: every row it makes there is made inside a transaction that is rolled back.

## On this computer

```bash
node scripts/real-postgres.mjs start     # a throw-away PostgreSQL, made-up data only
npm run check:real-database
node scripts/real-postgres.mjs stop      # removes it and everything in it
```

Here it also runs the cases that commit made-up leagues of their own (two sessions at the
same moment, the bin's nightly emptying, the owner's TRUNCATE in a rolled-back
transaction); `stop` throws them away.

## On a hosted database, at the founder's terminal

Only a person at a terminal, under the same guard and rules as `npm run league:make --
--hosted`: `MIGRATION_DATABASE_URL` and `PLATFORM_DATABASE_URL` given for this one command,
each passing the tracker's database guard, the certificate checked.

```bash
MIGRATION_DATABASE_URL=… PLATFORM_DATABASE_URL=… npm run check:real-database -- --hosted
```

It says where it connects and asks you to type `check`. Anything else runs nothing. Never
on the Al-Hadi tracker's project; the guard refuses it.

## What each line means

- `PASS name`: the database answered as expected.
- `FAIL name: saw …`: it did not; `saw` is what it answered (or `error` and a short code,
  never a message). With `(a known gap, closed by step N)`: a fault already planned for
  step N, which still counts as a failure until that step lands.
- `NOT RUN name: …`: needs committed made-up rows, so it runs on this computer only.
- The last line counts the cases. Exit code 0: every case that ran passed; 1: one failed;
  2: it could not start or connect, and nothing was checked.

Today five cases fail as known gaps: the four "removed while added" pairs (step 2.230) and
`activity-log-cannot-be-emptied-by-the-tables-owner` (step 2.231).

## What stays for the session

These need a browser, the host's cache or Supabase itself, and are checked by hand:

- the pages a person sees (the "First L." pages, step 2.96's byte-for-byte pages);
- what the host's cache keeps and clears;
- Supabase's own settings: whether its fence is forced, its pool, its logins, and
  migration 0020 over a copy holding leagues;
- the races that need committed rows on a hosted database (two publishes at once, the
  same tap twice, the take-over, two results at once), until a part of step 2.208 or
  step 2.133 makes and removes a committed made-up league there.
