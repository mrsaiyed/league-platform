# Restore the database

> **Rehearsed on 2026-11-29 on this computer's PostgreSQL** with `npm run rehearse:restore` (made-up data only): 181 rows in 53 tables before the dump and 181 in 53 tables after the restore, 227 comparisons all the same (every table's rows, its fence, its grants and column grants, its constraints, indexes, triggers and column defaults; each schema's grants and functions, each function's definition by a hash; each sequence; the role memberships, the default rights and every role's attributes, Supabase's own three roles included), and step 2.208's fence check on the restored copy: 56 of 61 cases passed, the other 5 the known gaps it lists.
>
> **NOT YET FOLLOWED on the test copy: that run is the founder's**, in a session the founder starts with the lead beside them, from the test copy into a scratch project. This page counts as written only once that run is done (T8 §11, T-165); it is then marked "followed on (date)" with the counts before and after and step 8's count of league owners who can sign in.

This page says how to put the platform's database back from a backup: what Supabase keeps, what has to be made first, what does not come back, and how to check the result. Made-up data only until the first outside league joins: never use a backup of the Al-Hadi tracker's project, or of real people's data, to fill a test copy (T-201).

For the test copy alone there is a quicker way: [make it again](restoring-the-database.md), since nothing real is in it.

## Which case are you in?

- **(a) The project is damaged but can still be reached** (rows spoiled or deleted, a bad change): restore from a dump made **before** the damage, [our own](#before-anything-goes-wrong-our-own-dump) or the plan's daily backup from before it. **Never make a fresh dump of the damaged project and restore that**: it copies the damage. Skip steps 1 and 2; follow steps 3 to 9 with the older files.
- **(b) The project is lost** (deleted, or cannot be reached at all): if the plan has its own daily backup, restore the latest one from Supabase's dashboard (to confirm on the day: whether the plan has one, how far back it goes, whether it can go into a new project, and whether it brings back the sign-in data), then follow steps 6 to 8 against it (to confirm). Otherwise use our own last dump, from the copy kept off the computer if this one is gone: steps 3 to 9.
- **(c) Nothing is wrong** (moving to a new project, or the founder's supervised run): steps 1 to 9.

## What Supabase keeps

- **On the plan in use (to confirm on the day):** the free plan keeps no backup you can download or restore yourself. The paid plan keeps one backup a day for the last 7 days, restored from the dashboard into the same project.
- **Continuous ("point-in-time") backup** lets you go back to any moment of the last 7 days, so at most a few minutes of games are lost (T8 §4). It is a paid add-on: switching it on is **the founder's yes to a cost**, asked before the first outside league joins (T-153). Until then a lost database loses everything since the last daily backup, or since our own last dump (next section).
- **Our own dump** (next section) is a file you keep. It is what this page restores, and what the rehearsal checks.

## Before anything goes wrong: our own dump

**Weekly while real leagues are on**, and before any risky change, make our own dump of the project. Each command asks for the password at its hidden question: never put a password in a command. Before them, let the owner read the job queue (SQL editor): `grant queue_owner to postgres with inherit true;`, and after them take it back: `revoke queue_owner from postgres;`.

Our data, the same schemas and options as the rehearsal (`ourSchemas` in `scripts/rehearse-restore-rules.mjs`), the certificate checked:

```bash
PGSSLMODE=verify-full PGSSLROOTCERT=project-ca.crt pg_dump --host ‹the Session pooler's host› --port 5432 \
  --username postgres.‹ref› --dbname postgres --format custom --file restore.dump \
  --schema public --schema sign_in --schema platform --schema kept_emails --schema migration_log --schema pgboss
```

The sign-in data, rows only (so every account comes back with its own id and every admin keeps their league; to confirm on the test copy):

```bash
PGSSLMODE=verify-full PGSSLROOTCERT=project-ca.crt pg_dump --host ‹the Session pooler's host› --port 5432 \
  --username postgres.‹ref› --dbname postgres --format custom --file accounts.dump \
  --data-only --table auth.users --table auth.identities
```

pg_dump must be the same version as the project's PostgreSQL or newer (to confirm). **Where the two files are kept:** never in this repository. They hold real people's data: keep them in a folder of their own on this computer, and a copy **off the computer as well, encrypted** with a passphrase kept in the password manager (for example `gpg --symmetric restore.dump`), so a lost computer does not lose the backup or give it away. Keep the last few weeks; delete older ones.

## Why the roles and logins come first

A dump of ours carries every table, every row, the fence's rules (row security and its policies) and every grant to the roles `app_user`, `sign_in_store` and `queue_owner`. It carries **no role and no password**: in PostgreSQL a role belongs to the whole server, not to the database. A restore into a database where those roles do not exist stops at the first grant. So the roles are made first, exactly as the migrations make them, and each login gets a **new** password (the old one stays with the old project).

## What a dump does not bring back

- **People's sign-ins, unless `accounts.dump` is restored too.** They are kept in the sign-in service's own schema (`auth`), which belongs to Supabase: our dump of our schemas never takes it, so the page dumps its two tables `auth.users` and `auth.identities` apart, rows only, and step 5 puts them back (to confirm on the test copy that the owner may write them). **The fallback, not the plan:** if they cannot be put back, each person signs up again with the same email and their account is found again by its email (to confirm on the test copy). Step 8 checks that every league's owner can sign in.
- **Waiting jobs**, unless the queue's schema `pgboss` is in the dump. Step 2 includes it; on the test copy its tables belong to `queue_owner`, so the dump needs step 1's grant (to confirm on the test copy: on this computer the queue was empty, so the rehearsal proves the schema and its rights come back, not a waiting job).
- **The owner's default right** that a new function is not runnable by everyone (migration 0005): it belongs to no schema, so step 6 puts it back.
- **Uploaded files** are kept by the file store, not the database (T8 §5); they are not part of this page.

## Steps

Each command runs at your terminal. A password is typed at the program's hidden question, never written in a command. Where you see `‹old›`, `‹new›` or `‹ref›`, use the project's reference read from the dashboard, read aloud; never the one in `supabase/site.json`, which is the Al-Hadi tracker's.

1. **Let the owner read the job queue for the dump** (on the old project, in the SQL editor): `grant queue_owner to postgres with inherit true;`
2. **Dump the old project as the tables' owner**: the two commands of [our own dump](#before-anything-goes-wrong-our-own-dump), with `‹old›` as the reference, then take step 1's grant back: `revoke queue_owner from postgres;`.
3. **Make the roles and logins first**, in the new, empty project (SQL editor), as the migrations make them:

   ```sql
   create role app_user with nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
   create role sign_in_store with nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
   create role queue_owner with nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
   create role app_login with login;
   grant app_user to app_login;
   grant sign_in_store to app_login;
   ```

   Then give the app's login a new password from your password manager at a hidden question, never in the SQL editor (it keeps a history): in `psql` connected to the new project as the owner, `\password app_login`.

   If the old project had another login (the worker's: `\du` on the old project lists them), make it again the same way with its own new password and the roles it had.

4. **Make the restore list without the schema `public`**, which every new project already has (otherwise the restore stops at "schema public already exists"):

   ```bash
   pg_restore --list restore.dump | grep -v ' SCHEMA - public ' > restore.list
   ```

5. **Restore as the tables' owner**, in one transaction, stopping at the first error, after letting the owner give the job queue's schema back to `queue_owner` (SQL editor: `grant queue_owner to postgres with set true, inherit false;`):

   ```bash
   PGSSLMODE=verify-full PGSSLROOTCERT=new-ca.crt pg_restore --host ‹the new Session pooler's host› --port 5432 \
     --username postgres.‹new› --dbname postgres --single-transaction --exit-on-error \
     --use-list restore.list restore.dump
   ```

   Then: `revoke queue_owner from postgres;`. Any error means nothing was restored: stop there. Then the accounts, rows only (to confirm on the test copy; if it is refused, the fallback above):

   ```bash
   PGSSLMODE=verify-full PGSSLROOTCERT=new-ca.crt pg_restore --host ‹the new Session pooler's host› --port 5432 \
     --username postgres.‹new› --dbname postgres --data-only --single-transaction --exit-on-error accounts.dump
   ```

6. **Put back the owner's default right, and take back what Supabase's own roles were given** (SQL editor), before the website is pointed at the new project:

   ```sql
   alter default privileges revoke execute on functions from public;
   select migration_log.revoke_hosted_api_roles();
   ```

   Why the second: a new Supabase project lets its own browser-facing roles (`anon`, `authenticated`, `service_role`) use every new table and function in `public`; migration 0005 took that away, and a restore makes every table again, so it must be taken away again.

7. **Check the fence** with step 2.208's script, against the new project ([checking the real database](check-the-real-database.md), "On a hosted database"):

   ```bash
   MIGRATION_DATABASE_URL=… PLATFORM_DATABASE_URL=… npm run check:real-database -- --hosted
   ```

   Every case passes, the known gaps aside.

8. **Count the rows before and after**: in the SQL editor of each project, `select count(*)` of `public.leagues`, `public.games` and `public.game_events` (to confirm: a fuller count the lead gives on the day). Then check that **every league's owner has an account** in the restored project, the two numbers equal:

   ```sql
   select count(*) as leagues_expected, count(u.id) as owners_found
   from public.leagues l
   join public.accounts a on a.id = l.owner_account_id
   left join auth.users u on u.id::text = a.sign_in_id;
   ```

   Write the counts before and after, and `owners_found` of `leagues_expected`, in the "followed on" line at the top. Fewer found than expected: those owners cannot reach their league; the restore is not finished.

9. **Point the website at the new project** as [making the test copy again](restoring-the-database.md) steps 5 to 8 say (the four settings on Render, the vault).

## One league put back by hand (T-155)

There is no button and no script for it, and it has not been rehearsed. When one league's data is spoiled and the others are fine, the lead restores the backup into a scratch project with this page, then copies that one league's rows back by its league ID, table by table in the order the tables depend on each other, as the tables' owner. It takes hours and care, which is why the admin's own remedies come first: the bin (30 days), site version history, import undo, score correction (T8 §5), and the league's own export (O-9).

## The quarterly rehearsal (T-154)

Every quarter `npm run rehearse:restore` runs on this computer, and once the paid plan is on, the latest backup is restored into a scratch project with this page. The lead writes the result as one dated line in `STATUS.md`, in these words:

> Restore rehearsed on ‹date›: `npm run rehearse:restore` on this computer, ‹comparisons› comparisons the same, ‹rows› rows in ‹tables› tables before and after, the fence check passed; on the test copy: ‹followed on (date) with the counts, or "not yet"›. Next by ‹the date three months on›.

## The rehearsal on this computer

```bash
npm run rehearse:restore                                      # passes: exit code 0
npm run rehearse:restore -- --leave-out public.standings_adjustments   # fails, naming that table
```

It starts two throw-away PostgreSQL servers of its own ([real PostgreSQL](real-postgres.md); folders `.local/pg-restore-from` and `.local/pg-restore-to`, ports 54331 and 54332), gives both Supabase's own three roles and their default rights on `public` (as a new Supabase project has them; the first before its migrations), loads the two made-up leagues of the two-league seed (a row in every league table) into the first, follows steps 2 to 6 above from the first into the second (our schemas only: this computer has no `auth`, so the accounts and step 8's owner check are not rehearsed), the second started empty as a new Supabase project is, compares the two one line per comparison (`SAME` or `DIFFERENT`), and runs `npm run check:real-database -- --folder .local/pg-restore-to` against the restored copy. It refuses any address not on this computer, gives pg_dump and pg_restore no setting from your shell, and stops both servers and removes the dump at the end. Exit code 0: everything the same and the fence check passed; 1: a difference, or a role or schema this page does not name; 2: it could not run. `tests/real-postgres/restore-rehearsal.test.ts` runs both lines above.
