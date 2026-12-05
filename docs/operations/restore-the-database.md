# Restore the database

> **Rehearsed on 2026-11-29 on this computer's PostgreSQL** with `npm run rehearse:restore` (made-up data only): 181 rows in 53 tables before the dump and 181 in 53 tables after the restore, 227 comparisons all the same (every table's rows, its fence, its grants and column grants, its constraints, indexes, triggers and column defaults; each schema's grants and functions, each function's definition by a hash; each sequence; the role memberships, the default rights and every role's attributes, Supabase's own three roles included), and step 2.208's fence check on the restored copy: 56 of 61 cases passed, the other 5 the known gaps it lists.
>
> **NOT YET FOLLOWED on the test copy: that run is the founder's**, in a session the founder starts with the lead beside them, from the test copy into a scratch project. This page counts as written only once that run is done (T8 §11, T-165); it is then marked "followed on (date)" with the counts before and after and step 8's count of league owners who can sign in (and, if the fallback of step 5 was used, how many accounts it unlinked).

This page says how to put the platform's database back from a backup: what Supabase keeps, what has to be made first, what does not come back, and how to check the result. Made-up data only until the first outside league joins: never use a backup of the Al-Hadi tracker's project, or of real people's data, to fill a test copy (T-201).

For the test copy alone there is a quicker way: [make it again](restoring-the-database.md), since nothing real is in it.

## Which case are you in?

- **(a) The project is damaged but can still be reached** (rows spoiled or deleted, a bad change): restore from a dump made **before** the damage, [our own](#before-anything-goes-wrong-our-own-dump) (the dated files from before it) or the plan's daily backup from before it. **Never restore a fresh dump of the damaged project**: it copies the damage. But before restoring from any backup, dump the damaged project as it is (step 1, the first command of our own dump with `--file "$HOME/srleagues-backups/damaged-YYYY-MM-DD.dump"`, then step 2's `revoke`) and keep that file: it is never restored from, it holds the games played since the backup, which the lead puts back by hand afterwards [as one league is put back](#one-league-put-back-by-hand-t-155). Then follow steps 3 to 10 with the dated files from before the damage.
- **(b) The project is lost** (deleted, or cannot be reached at all): if the plan has its own daily backup, restore the latest one from Supabase's dashboard (to confirm on the day: whether the plan has one, how far back it goes, whether it can go into a new project, and whether it brings back the sign-in data), then follow steps 6 to 10 against it (to confirm). Otherwise use our own last dump, from the copy kept off the computer if this one is gone: steps 3 to 10.
- **(c) Nothing is wrong** (moving to a new project, or the founder's supervised run): steps 1 to 10.

## What Supabase keeps

- **On the plan in use (to confirm on the day):** the free plan keeps no backup you can download or restore yourself. The paid plan keeps one backup a day for the last 7 days, restored from the dashboard into the same project.
- **Continuous ("point-in-time") backup** lets you go back to any moment of the last 7 days, so at most a few minutes of games are lost (T8 §4). It is a paid add-on: switching it on is **the founder's yes to a cost**, asked before the first outside league joins (T-153). Until then a lost database loses everything since the last daily backup, or since our own last dump (next section).
- **Our own dump** (next section) is a file you keep. It is what this page restores, and what the rehearsal checks.

## Before anything goes wrong: our own dump

**Weekly while real leagues are on**, and before any risky change, make our own dump of the project.

**The files go in a folder outside the project's folder**, never in it, so no commit can ever take them and no AI session working in the project can read them: `~/srleagues-backups/`. Make it once, readable by you alone: `mkdir -p ~/srleagues-backups && chmod 700 ~/srleagues-backups`. Download the project's certificate into it as `project-ca.crt` (and the new project's, in a restore, as `new-ca.crt`). Every command below names that folder in full, so it writes there whichever folder the terminal is in. The project's `.gitignore` also ignores `*.dump` and `restore.list`, as a second guard, never as the place to keep them. Each command asks for the password at its hidden question: never put a password in a command. Before them, let the owner read the job queue (SQL editor): `grant queue_owner to postgres with inherit true;`, and after them take it back: `revoke queue_owner from postgres;`.

Our data, the same schemas and options as the rehearsal (`ourSchemas` in `scripts/rehearse-restore-rules.mjs`), the certificate checked:

```bash
PGSSLMODE=verify-full PGSSLROOTCERT="$HOME/srleagues-backups/project-ca.crt" pg_dump --host ‹the Session pooler's host› --port 5432 \
  --username postgres.‹ref› --dbname postgres --format custom --file "$HOME/srleagues-backups/restore-YYYY-MM-DD.dump" \
  --schema public --schema sign_in --schema email_status --schema platform --schema kept_emails --schema migration_log --schema pgboss \
  --schema worker_watch --schema live_listening
```

The sign-in data, rows only (so every account comes back with its own id and every admin keeps their league; to confirm on the test copy):

```bash
PGSSLMODE=verify-full PGSSLROOTCERT="$HOME/srleagues-backups/project-ca.crt" pg_dump --host ‹the Session pooler's host› --port 5432 \
  --username postgres.‹ref› --dbname postgres --format custom --file "$HOME/srleagues-backups/accounts-YYYY-MM-DD.dump" \
  --data-only --table auth.users --table auth.identities
```

pg_dump must be the same version as the project's PostgreSQL or newer (to confirm). **Each file's name carries the day it was made** (`YYYY-MM-DD` is that day, for example `restore-2026-11-29.dump`), so the right one is found when something goes wrong. **Where the two files are kept:** never in this repository. They hold real people's data: keep them in `~/srleagues-backups/` on this computer (above), and a copy **off the computer as well, encrypted** with a passphrase kept in the password manager (`gpg --symmetric restore-YYYY-MM-DD.dump` makes `restore-YYYY-MM-DD.dump.gpg`; the same for `accounts-YYYY-MM-DD.dump`), so a lost computer does not lose the backup or give it away. Keep the last eight weeks, here and off the computer, and delete older ones, but **never delete a copy from before damage was noticed**: once something is wrong, delete nothing until it is put right.

## Why the roles and logins come first

A dump of ours carries every table, every row, the fence's rules (row security and its policies) and every grant to the roles `app_user`, `sign_in_store` and `queue_owner`. It carries **no role and no password**: in PostgreSQL a role belongs to the whole server, not to the database. A restore into a database where those roles do not exist stops at the first grant. So the roles are made first, exactly as the migrations make them, and each login gets a **new** password (the old one stays with the old project).

## What a dump does not bring back

- **People's sign-ins, unless `accounts-YYYY-MM-DD.dump` is restored too.** They are kept in the sign-in service's own schema (`auth`), which belongs to Supabase: our dump of our schemas never takes it, so the page dumps its two tables `auth.users` and `auth.identities` apart, rows only, and step 5 puts them back (to confirm on the test copy that the owner may write them). **The fallback, not the plan** (step 5): if they cannot be put back, every account's link to its old sign-in user is emptied before sign-up is reopened, and each account is claimed again at its owner's next sign-in with the same email. That is safe because the website links an account found by its email only once Supabase has confirmed that address (a code or link sent to it, or Google), and does not open signing in on a service that does not confirm addresses ([record 052](../architecture/decisions/052-accounts-on-the-real-database.md)). Step 8 checks that every league's owner can sign in.
- **Waiting jobs**, unless the queue's schema `pgboss` is in the dump. Step 2 includes it; on the test copy its tables belong to `queue_owner`, so the dump needs step 1's grant (to confirm on the test copy: on this computer the queue was empty, so the rehearsal proves the schema and its rights come back, not a waiting job).
- **The owner's default right** that a new function is not runnable by everyone (migration 0005): it belongs to no schema, so step 6 puts it back.
- **Uploaded files** are kept by the file store, not the database (T8 §5); they are not part of this page.

## Steps

**First, stop the real website**, whichever case you are in, so nothing is written to the old project while it is dumped and restored (a score, a roster change or a sign-up made then would be lost): check that no game is being scored right now (Admin → Games, today's games; if one is live, wait for it to end), then in Render open **the real web service** (read its name aloud: not the test copy's), Settings, **Suspend** (to confirm the button's name). It stays suspended until the last step below.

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

4. **Make the restore list without the schema `public`**, from the dated file you restore (in case (a), the last one from before the damage; never `damaged-…`), which every new project already has (otherwise the restore stops at "schema public already exists"):

   ```bash
   pg_restore --list "$HOME/srleagues-backups/restore-YYYY-MM-DD.dump" | grep -v ' SCHEMA - public ' \
     > "$HOME/srleagues-backups/restore.list"
   ```

5. **Restore as the tables' owner**, in one transaction, stopping at the first error, after letting the owner give the job queue's schema back to `queue_owner` (SQL editor: `grant queue_owner to postgres with set true, inherit false;`):

   ```bash
   PGSSLMODE=verify-full PGSSLROOTCERT="$HOME/srleagues-backups/new-ca.crt" pg_restore --host ‹the new Session pooler's host› --port 5432 \
     --username postgres.‹new› --dbname postgres --single-transaction --exit-on-error \
     --use-list "$HOME/srleagues-backups/restore.list" "$HOME/srleagues-backups/restore-YYYY-MM-DD.dump"
   ```

   Then: `revoke queue_owner from postgres;`. Any error means nothing was restored: stop there. Then the accounts, rows only, from the file of the same date (to confirm on the test copy):

   ```bash
   PGSSLMODE=verify-full PGSSLROOTCERT="$HOME/srleagues-backups/new-ca.crt" pg_restore --host ‹the new Session pooler's host› --port 5432 \
     --username postgres.‹new› --dbname postgres --data-only --single-transaction --exit-on-error \
     "$HOME/srleagues-backups/accounts-YYYY-MM-DD.dump"
   ```

   **Only if that file could not be put back** (refused, or there is none): the fallback, before sign-up is reopened (step 10). As the tables' owner (SQL editor), in one transaction:

   ```sql
   begin;
   select count(*) as linked from public.accounts where sign_in_id is not null;
   update public.accounts set sign_in_id = null where sign_in_id is not null;
   commit;
   ```

   The update's count equals `linked`; write it down for the "followed on" line. Each account is then claimed again at its owner's next sign-in by email (above). Until an owner has signed in again, removing their draft league does not ask for their email: remove no league before then.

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
   select count(*) as leagues_expected,
     count(*) filter (where u.id is not null
       or (a.sign_in_id is null and a.email not like '%.invalid')) as owners_found
   from public.leagues l
   join public.accounts a on a.id = l.owner_account_id
   left join auth.users u on u.id::text = a.sign_in_id;
   ```

   Write the counts before and after, and `owners_found` of `leagues_expected`, in the "followed on" line at the top. An owner is found when their account is linked to a sign-in user that is there, or is not linked (after the fallback, or never signed in) and so is claimed at their next sign-in by email. Fewer found than expected: those owners cannot reach their league; the restore is not finished.

9. **Point the real website at the new project.** In Render open **the real web service** (read its name aloud: not the test copy's), **Environment**, and change the four settings that name the old project:
   - `PLATFORM_DATABASE_URL`: `app_login`'s address on the new project's Session pooler, with the new reference in its user name and step 3's new password;
   - `PLATFORM_DATABASE_CA`: the text of the new project's certificate (`new-ca.crt`);
   - `SUPABASE_URL`: `https://‹new›.supabase.co`;
   - `SUPABASE_SECRET_KEY`: the new project's secret key (Supabase dashboard, API keys).

   If the worker runs as a service of its own, change the same settings there. Then put the new project's owner password and `app_login`'s new password in your vault in place of the old ones.

10. **Resume the real web service** (Render, Settings, **Resume**), deploy the commit it ran before by hand and read the log together ([releasing and going back](releasing-and-going-back.md), section 2), then save one form and see the page it leads to. Only now is sign-up open again.

## One league put back by hand (T-155)

There is no button and no script for it, and it has not been rehearsed. When one league's data is spoiled and the others are fine, the lead restores the backup into a scratch project with this page, then copies that one league's rows back by its league ID, table by table in the order the tables depend on each other, as the tables' owner. The games played since the backup are put back the same way from `damaged-YYYY-MM-DD.dump` (case (a)), restored into a scratch project of its own, never into the restored one. It takes hours and care, which is why the admin's own remedies come first: the bin (30 days), site version history, import undo, score correction (T8 §5), and the league's own export (O-9).

## The quarterly rehearsal (T-154)

Every quarter `npm run rehearse:restore` runs on this computer, and once the paid plan is on, the latest backup is restored into a scratch project with this page. The lead writes the result as one dated line in `STATUS.md`, in these words:

> Restore rehearsed on ‹date›: `npm run rehearse:restore` on this computer, ‹comparisons› comparisons the same, ‹rows› rows in ‹tables› tables before and after, the fence check passed; on the test copy: ‹followed on (date) with the counts, or "not yet"›. Next by ‹the date three months on›.

## The rehearsal on this computer

```bash
npm run rehearse:restore                                      # passes: exit code 0
npm run rehearse:restore -- --leave-out public.standings_adjustments   # fails, naming that table
```

It starts two throw-away PostgreSQL servers of its own ([real PostgreSQL](real-postgres.md); folders `.local/pg-restore-from` and `.local/pg-restore-to`, ports 54331 and 54332), gives both Supabase's own three roles and their default rights on `public` (as a new Supabase project has them; the first before its migrations), loads the two made-up leagues of the two-league seed (a row in every league table) into the first, follows steps 2 to 6 above from the first into the second (our schemas only: this computer has no `auth`, so the accounts and step 8's owner check are not rehearsed), the second started empty as a new Supabase project is, compares the two one line per comparison (`SAME` or `DIFFERENT`), and runs `npm run check:real-database -- --folder .local/pg-restore-to` against the restored copy. It refuses any address not on this computer, gives pg_dump and pg_restore no setting from your shell, and stops both servers and removes the dump at the end. Exit code 0: everything the same and the fence check passed; 1: a difference, or a role or schema this page does not name; 2: it could not run. `tests/real-postgres/restore-rehearsal.test.ts` runs both lines above.
