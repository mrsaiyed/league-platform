# Setting up a new test copy

> **Not yet followed.** This procedure counts as written only once it has been followed in the supervised session the founder starts with the lead beside them (T8 §11, T-165; it is the audit 2.110's section 10, steps 3 to 13, as the lead corrected it). Until then it is **not verified**. When it has been followed, the lead writes "Followed on (date)" here.

> **Followed on this computer on 2026-11-22 by `npm run rehearse:test-copy`** (step 2.207), with made-up data only: a throw-away PostgreSQL 16 with a certificate, the sign-in service's stand-in answering over HTTP, the website built as the image builds it and started in staging mode with exactly the Render page's settings, steps 1 to 5, 7 and 8.1 to 8.3 in order (8.1 with the first test's walk to the final table, a second browser watching signed out). `--expect-refusal=certificate` and `--expect-refusal=confirm-email` show the website refusing to start, in its own words, with the certificate setting taken out and with "Confirm email" off. It is a command the lead runs; GitHub's machines do not run it. Since step 2.331 it goes on into section 9 in its order: it does part 9.2 (the callback address refuses an unsigned message), 9.4 (the start at step 7) and 9.8 (the two health addresses), and names 9.1, 9.6 (its own rehearsal, `npm run rehearse:restore`) and 9.7 as left for the session. **Since step 2.340 (2026-12-06) it also does 9.3 and 9.5:** it makes `worker_login` as "Later: the worker's own login" says, starts the worker with the worker's settings listed there and nothing else, and sees `/api/v1/health/everything` turn from 503 (`"worker":"late"`) to 200 (`"worker":"ok"`); it resets the owner's password with the code read by `node scripts/read-kept-emails.mjs --hosted`, signs in with the new one, and sees the code's fifth wrong try and the sixth try (with the right code) refused in the product's own words. On 2026-12-06 it passed whole, the walk's 65 checks included.
>
> **The league is published by its owner before the second sitting.** The league `league:make` makes is a **draft**: until it is published, a visitor who is signed out gets "not found" on every page of it. Its owner publishes it in League settings, in the Publishing part at the top, once its "Must fix before publishing" list is met (step 8.1.4 below). The rehearsal checks the "not found" once, has the owner publish after step 15 of the first test's walk, and then has the visitor, signed out, read the league home, game 1, the standings and the statistics.
>
> **What a rehearsal cannot show, and the session must prove:** Supabase's Session pooler and its PostgreSQL 17 (the rehearsal's is 16, reached directly); the real certificate file from the dashboard and its name; Render's proxies in front (`TRUSTED_PROXY=one`, step 8.5: here nothing stood in front); the real sign-in service (its "Confirm email" switch, its codes, its limits); a cold start on the free instance, and Render's build of `platform.Dockerfile`; the hidden typing at the founder's own terminal and their own `psql` (here a pseudo-terminal typed the answers); the SQL editor itself (here `psql` as the owner stood in); step 6's checks and steps 8.4 and 8.5; and the bot check, which the copy starts without (see the Render page). Nor these:
>
> - the pooler's dotted user name, `app_login.<reference>`, getting past the website's start check and the tracker guard (here the user name was plain `app_login`);
> - `verify-full` against the pooler's own host name with the dashboard's certificate (here the certificate was made for the rehearsal's own server);
> - pasting a certificate of many lines into Render's settings field (here it was handed over whole by the script);
> - https: cookies marked Secure, and the check that a saved form came from the site itself (its Origin) with Render's proxy in front (here it was plain http on this computer);
> - `league:make`'s questions answered by a person (the rehearsal passes every answer as a flag, and the time zone it suggests is this computer's);
> - the "Before the day" steps of [make a league](make-a-league.md), which the rehearsal skips;
> - Supabase's own sign-up emails and their limits (here the stand-in kept the codes);
> - that a planted build without the "do not index" header fails `check:test-copy`: that is proved against a made-up server in the check's own test, not against a planted build of the real app.

A **test copy** is the whole platform online with made-up data only: its own Supabase project (database and sign-in), and the website on Render. Never the Al-Hadi tracker's project, the one named in `supabase/site.json`.

**Who does what.** The founder, at their own computer, types every address, password and key, in the Supabase and Render dashboards and at their terminal. The lead reads the screen with them and never holds a password. If what you see at a step is not what it says here, stop there and do not go on.

The order matters: steps 1 to 5 are all done **before the website is started** (step 7). Step 6 needs a league, so it is done after step 8's first check.

## 1. Check it is the right project

In the Supabase dashboard, open the test copy's project and read its **reference** aloud (the short code in its address). Then read the one in `supabase/site.json`. **They must be different.** If they are the same, stop: that is the tracker's live project.

## 2. Turn "Confirm email" on

In the test copy's dashboard: **Authentication**, then **Sign In / Providers**, then **Email**: "Confirm email" **on**. See the switch on.

Without it, the first person to sign up with an owner's address would take that league. The website checks this itself and refuses to start while it is off (step 2.115), and says what to turn on and where.

## 3. Apply the database changes

First download the test copy's database certificate (Supabase dashboard, **Database** settings, **SSL**; to confirm on the day) into the repository folder as `staging-ca.crt`: every command below and the Render setting `PLATFORM_DATABASE_CA` use that one file. Git ignores it (`*.crt`), so it is never committed.

At your terminal, run the release command against the new copy, as the tables' owner, the certificate checked: section 1 of [releasing and going back](releasing-and-going-back.md). The address you type has no password in it; paste the owner's password from your vault when the command asks (nothing shows while you do). See every change listed as applied, up to the newest. Run it again: nothing applied.

This makes the tables, the two roles the website needs, `app_user` and `sign_in_store`, and the job queue's role `queue_owner` with its empty schema `pgboss` (change 0031). None of them can sign in by itself, and no login is given `queue_owner` here.

## 4. Make the website's own login, `app_login`

The website never signs in as the tables' owner. It has its own login, which can only do what `app_user` may do, inside one league at a time.

1. Make a new, long, random password in your password manager, of letters and digits only (no `@`, `/`, `:`, `#` or `%`: those signs would break the address the password is later written into), and save it there under "test copy: app_login".
2. In the dashboard's **SQL editor**, make the login **without** a password (a password typed there could be kept in the editor's saved queries or in the database's logs):

   ```sql
   create role app_login login;
   grant app_user to app_login;
   ```

   See "Success". Until step 3 it has no password, so nobody can sign in with it.

3. Give it its password **at your own terminal**, with PostgreSQL's own program `psql` (to confirm it is installed: `psql --version`; on a Mac it comes with `brew install libpq`, which does not put `psql` where the terminal finds it: after it, run `brew link --force libpq` once, or call it by its whole path, `$(brew --prefix libpq)/bin/psql`; to confirm on your computer). Connect as the tables' owner, with no password in the address:

   ```bash
   psql 'postgresql://postgres.<reference>@<pooler host>:5432/postgres?sslmode=verify-full&sslrootcert=staging-ca.crt'
   ```

   It asks for the owner's password (nothing shows while you paste it). Then type `\password app_login`, paste `app_login`'s password twice when asked (nothing shows either), and type `\q` to leave. `\password` sends the database a scrambled form of the password, never the password itself, so it is in no log and no history (to confirm on the test copy).

## 5. Give it the sign-in store, once

Back in the dashboard's **SQL editor** (step 4's `psql` was left with `\q`), run once:

```sql
grant sign_in_store to app_login;
```

See "Success" (or that it is already granted). The website refuses to start until its login has this (record 055).

## 6. The checks on the real database

**Not here: after step 8's first check.** The checks on real PostgreSQL are the lists headed "FOR THE SUPERVISED SESSION ON REAL POSTGRESQL" in step 2.93's line of `docs/build/STAGE-2.md`. They need a league, its season and its owner signed in, so on a new, empty copy they can only be run once step 8.1 has made them. The lead and you run them then, together (or by hand, as the lead reads them out). Every one must answer as its line says; any other answer stops the session. Before that, the website's own start (step 7) is the check of `app_login`: it refuses a login that owns tables, bypasses the fence or lacks the sign-in store.

## 7. Start the website on Render

Follow [the test copy on Render](render-test-copy.md): one web service, the free instance, automatic deploys off, every setting typed by you and checked against its list one by one. `PLATFORM_DATABASE_URL` is `app_login`'s address on the **Session pooler**, port 5432, written like this (to confirm on the day):

```text
postgresql://app_login.<reference>:<app_login's password>@<pooler host>:5432/postgres
```

The dashboard's **Connect** panel, under Session pooler, shows the same address with `postgres.<reference>` as the user name: put `app_login` in place of `postgres`, keep the dot and the reference after it, and put `app_login`'s password from your vault after the `:`. `<pooler host>` is the host it shows (it ends in `pooler.supabase.com`). Never the direct address (`db.<reference>.supabase.co`) and never port 6543.

**While you paste `app_login`'s password into Render's field**, stop sharing your screen, or have the lead look away: Render's field can show what is in it. Once it is saved, look at it once more and check the address is whole (the user name with its dot and reference, the password, the host and port 5432), then hide it again.

Then deploy the commit the release command named, and read the log together: section 2 of [releasing and going back](releasing-and-going-back.md).

## 8. The first checks on the copy

1. **Save one form** (step 2.239). This comes first, before anything else, in this order:
   1. **Health.** `https://<name>.onrender.com/api/v1/health` answers `"status":"ok"` with its database check. Until a league exists, this is the only check.
   2. **Sign-up and the code.** Once a league and its owner exist ([make a league](make-a-league.md)), the owner signs up on the copy's `/signup` page with the owner's made-up address, and the code they are sent is read at your terminal with `node scripts/read-kept-emails.mjs --hosted --to <the owner's address>` ([reading the test copy's codes](reading-test-copy-codes.md): the test copy sends no real email).
   3. **Save one form.** Signed in as the owner, change one thing in a form, save, and see the page it leads to, with the change.
   4. **The league is a draft until its owner publishes it.** A league made this way is a **draft**: its pages open for its owner and staff only, and to a visitor, signed out, each one is "not found". Before the second sitting (guests on their phones, signed out), the owner opens League settings: the **Publishing** part at the top says the league is a draft and lists what must be fixed first, each item met or not with where to put it right. A league made by `league:make` has its contact email already; for a league with players under 18 the list asks first to save "Names on public pages" under Privacy, even to keep how it starts. When every item is met, tap "Publish", then "Publish" again when it asks once. It says "The league is published." and visitors can then see it (with its season shown, step 5).
   5. **Show the season.** The season starts **hidden**: in Season settings, tap "Show this season to visitors", then "Yes". It then says the season "is shown, but visitors cannot see this league until it is published".
2. **From a phone, signed out:** any page shows the test-copy notice; the page's headers say `noindex`, and so does `/robots.txt`.
3. **From a phone:** `/signin/kept-emails`, `/signin/made-up-people` and `/signin/no-such-page` give the same "not found" page.

   **The lead, at the same time, from their own terminal.** First open `https://<name>.onrender.com/api/v1/health` in a browser and wait until it says "ok": a free instance that has gone to sleep takes longer to wake than the check waits for each answer (10 seconds). Then: `npm run check:test-copy -- https://<name>.onrender.com --without-action`. It reads only and holds no secret, and checks 2 and 3 line by line. Every line must say `passed`, except the posted "be this person" line, which says `NOT CHECKED` with its reason: nobody outside a hosted copy can know that action's id, which changes with every build. The rehearsal on this computer, on the same commit, is what proves that line (it runs the check with the build's own manifest). The lead runs the same command again **after every release** ([releasing and going back](releasing-and-going-back.md), section 3).

4. **From a phone:** signing up with a real-looking address that is not made up is refused in plain words.
5. **Two phones, two addresses.** Wrong passwords typed for an address lock that **address** for 15 minutes on every network. So, to see that one visitor's wrong guesses do not lock out everyone, phone A types wrong passwords for one made-up address, and phone B, on mobile data, signs in with a **different** made-up address. Phone B must be let in; if not, `TRUSTED_PROXY` is wrong for Render: stop.

## 9. The online session, in order (step 2.331)

Everything below has been built and tried only on this computer, on made-up data. Each part is **not verified** until it has been done here, on the test copy, in a session the founder started with the lead beside them. Do the parts in this order, after step 8 (the website is running and a league exists). Each says what to set, what to see, and what the rehearsal on this computer did or could not do. A part that cannot be done that day is written down as not done; the next part can still go on.

### 9.1 Live updates: "Allow public access" off, then the public key (steps 2.124 and 2.116)

1. In the test copy's Supabase dashboard: **Realtime**, then its **Settings**: "Allow public access" **off** (to confirm where the switch is on the day). See it off. This comes first: with it on, a browser could listen to a channel without the listening rules of migration 0069.
2. In Render, add the setting `SUPABASE_PUBLISHABLE_KEY`: the test copy's **publishable** key (Supabase dashboard, API keys; it starts `sb_publishable_`, to confirm). It is public by design: every home, schedule and game page carries it. The website refuses a secret key put there by mistake. Save, and let Render deploy again.
3. **The check.** On one phone, signed in as a scorekeeper, open a game and record a play. On a second screen, signed out, have the same game's page open: the play must show within **two seconds**. Do it a few times; then the same with the home page's Live marker and running score.
4. Without the key, pages ask again every 5 seconds: it works, but plays show up to about 7 seconds late.

The rehearsal does **not** do this part: there is no stand-in for Supabase's live-updates service on this computer (the browser tests use a made-up one, `live-game-service-test`).

### 9.2 Email delivery callbacks: `EMAIL_CALLBACK_SECRET` and the callback address (step 2.137)

The test copy sends no real email (every email is kept: [reading the test copy's codes](reading-test-copy-codes.md)), so no email service calls it back yet. What can be checked is that the callback address exists and refuses a message that is not signed.

1. `EMAIL_CALLBACK_SECRET` is set at step 7 with the other settings (it is in [the Render page's](render-test-copy.md) table). For the test copy it is a made-up value you make in your password manager: `whsec_` followed by at least 24 letters and digits. When the live site has an email service, its value is the signing secret that service gives for its callback; the test copy's is never reused.
2. The **delivery callback address** is `https://<name>.onrender.com/api/v1/email/status`. It is the address given to the email service, later, as its callback ("webhook").
3. **The check, from the lead's terminal** (it needs no secret): `curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<name>.onrender.com/api/v1/email/status` answers **401** (refused: not signed). **404** means the setting is missing.

The rehearsal does this check.

### 9.3 The worker: `grant sign_in_store to worker_login`, and its two sign-in settings (steps 2.91 and 2.133)

**Only when the worker is added.** The first test copy runs without the worker. The worker needs Render's smallest paid instance (about $7 a month; check the price first): adding it is the founder's spending, so it waits for their word. When it is added:

1. Make `worker_login` as in "Later: the worker's own login" below, **including** its step 4, `grant sign_in_store to worker_login;`: the worker's nightly tidy of the sign-in store (step 2.91) works through that role. Without it the worker logs `worker.sessions_tidy_failed` every night.
2. On the worker's own Render service, set `SUPABASE_URL` and `SUPABASE_SECRET_KEY`, the same two values the website has (step 2.133). With them the worker removes from the sign-in service the user of an account deleted with "Delete my account". Without them it starts, logs `worker.sign_in_removals_off`, and those removals wait.
3. **The check.** The worker's log says it started and shows neither line above, and `https://<name>.onrender.com/api/v1/health/everything` answers `"status":"ok"` within a minute of its start (part 9.8).

**Rehearsed on 2026-12-06 (step 2.340):** `npm run rehearse:test-copy` made `worker_login` exactly as "Later: the worker's own login" says (its password typed at the terminal with `\password`), started the worker with the settings listed there and nothing else (only its health port differed, as this computer's port 3001 may be taken), and saw `/api/v1/health/everything` turn from 503 (`"worker":"late"`) to 200 (`"worker":"ok"`) within seconds, its log showing neither line above; part 9.8 then stopped it by its own process id. It also found the list of the worker's settings incomplete (without `APP_ENV`, `PUBLIC_BASE_URL` and `EMAIL_FROM` it refuses to start, naming them): the list below is now whole. What it could not show: Render's background worker, its paid instance, the pooler's dotted user name `worker_login.<reference>`, the real sign-in service.

### 9.4 The start-up safety check's first start (step 2.238)

The website refuses to start when the database's protections between leagues have been changed by hand (it reads the fence itself, not only who holds the key). It has been tried only on made-up databases. Its first real start is step 7: read that log together.

- If it started, this part is done: write it down.
- If it refuses and names a function or table of Supabase's own (not one of ours), stop: the lead reviews it, or takes the website's access to it away, before anything else.

The rehearsal does this at its step 7, on a bare database made as a new Supabase project is (not Supabase's own, so its functions are not there).

### 9.5 A sign-in, a reset and five wrong codes (step 2.234)

The limits on wrong sign-in tries, the known-device cookie and the caps on asking for a code have been tried only on the made-up sign-in stand-in.

1. `SESSION_SECRET` is set at step 7 with the other settings: a long random value of at least 32 letters and digits, made in your password manager. Without it the known-device cookie's secret is taken from `SUPABASE_SECRET_KEY`, so changing that key would make every device unknown again.
2. **A sign-in.** On a phone, sign in as the owner with the right password: it lets you in.
3. **A reset.** Signed out, ask for a new password for a made-up address, read the code at your terminal (`node scripts/read-kept-emails.mjs --hosted --to <the address>`), type it and choose a new password. Sign in with the new one.
4. **Five wrong codes.** Ask for a code again and type a wrong code five times. The first four answer "That code is not right. Check the email and try again."; the fifth uses the code up and answers "Too many tries with this code. Ask for a new one." From then on that code is refused even when it is the right one, with the same words; a new code (“Send a new code”) works again.

**Rehearsed on 2026-12-06 (step 2.340):** the owner's sign-in in the walk; then, signed out, at phone width, the reset of the owner's password with the code read by `node scripts/read-kept-emails.mjs --hosted`, a sign-in with the new password on another device, and a code asked for again given four "not right" answers, the fifth wrong try and the sixth try (the right code) both refused with "Too many tries with this code. Ask for a new one." What it could not show: the real sign-in service's own limits and email, and a real phone.

### 9.6 The restore into a scratch project (step 2.210)

Follow [restore the database](restore-the-database.md) **from the test copy into a scratch Supabase project** made for the day and deleted afterwards (a new free project; if it would cost money, it waits for the founder's word). When every step has answered as that page says, the lead writes "Followed on (date)" on it.

The rehearsal for this part is its own: `npm run rehearse:restore` (that page, "The rehearsal on this computer").

### 9.7 The online figures (step 2.215)

**Not built yet.** When step 2.215 lands, the lead runs its measuring script against the test copy in this session: how long a tap takes to show on a second screen (within 2 seconds, 95 times in 100) and how long a public page's main content takes on a slow phone. The figures go with their date into `docs/operations/measured.md`. Until then no speed figure is promised to anyone.

### 9.8 The uptime checker (step 2.209)

Signing up for an outside uptime checker is the founder's (an account in their name; check the price first: [what is watched](what-is-watched.md)). It needs no setting on our side.

- **With the worker running**, point it at `https://<name>.onrender.com/api/v1/health/everything`: the one check that covers the website, its database and the worker. It answers 200 with `"status":"ok"`.
- **While the test copy runs without the worker**, that address answers **503** with `"worker":"late"`: that is expected, not a fault. Point the checker at `/api/v1/health` (the website and its database) until the worker exists.
- **The check.** Open both addresses in a browser and see the answers above; then suspend the website once in Render, see the checker report it, and resume it.

The rehearsal opens both addresses: `/api/v1/health/everything` answers 503 with the worker "late" before part 9.3 starts the worker, and 200 here, with it running; `/api/v1/health` answers 200. It then stops the worker by its own process id, as Render stops it.

## The founder's items for the test copy, and where each is here

Every open item under "Needs the founder" in `docs/build/STATUS.md` that names the test copy is listed here with what it names; `tests/online-session-page.test.mjs` fails when one is missing.

| The item (as `STATUS.md` names it)                                                                                                                        | Where it is done                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Live updates on the test copy (steps 2.124 and 2.116)                                                                                                     | 9.1                                                                                      |
| "Delete my account" needs two settings on the worker (step 2.133, `render-test-copy.md`)                                                                  | 9.3                                                                                      |
| The start-up safety check (step 2.238; the worker's start waited for step 2.112)                                                                          | 9.4 and 9.3                                                                              |
| A sign-in, a reset and five wrong codes (step 2.234)                                                                                                      | 9.5                                                                                      |
| A restore you can trust (step 2.210, `restore-the-database.md`; the uptime checker of step 2.209)                                                         | 9.6 and 9.8                                                                              |
| Two new things: the lawyer's question 13 (`respond-to-an-incident.md`, not part of this session) and the restore (step 2.210)                             | 9.6                                                                                      |
| What is wanted for the first online test copy (T-270; the database password of step 2.95; "Confirm email" of step 2.115)                                  | steps 2 to 5                                                                             |
| Stage 1 checklist (T-83, T-166, T-167; leaked-password protection, T-85; continuous backup's cost, T-153; the session once steps 2.92 to 2.97 had landed) | accounts, vault and prices are the founder's, before step 1; the session is steps 1 to 9 |
| Seeing the new product online (T-270; steps 2.93, 2.95, 2.96 and 2.97 are built; `run-it-locally.md` on this computer)                                    | the whole page                                                                           |
| Making the first leagues on the test copy (step 2.125; removing a league, step 2.150; `make-a-league.md`)                                                 | step 8.1                                                                                 |
| Faraj's history into a hosted database (step 2.258, `transfer-faraj-history.md`)                                                                          | a sitting of its own, after this session                                                 |
| The association demo (step 2.271, `association-demo.md`)                                                                                                  | **never on the test copy**: only on the platform's own real project                      |
| Leaked-password protection (T-85): off on the test copy                                                                                                   | the founder's choice; if it needs a paid plan it costs money                             |
| Google sign-in: off on the test copy                                                                                                                      | needs a sign-in key made in the founder's Google account                                 |

## Where each password lives, and how it is changed

| Login or key                                            | Where it lives                                                                                                                   | Never                                                                                                       | How it is changed                                                |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| The tables' owner (`postgres`), the **migration login** | Your password vault only; pasted at your terminal when the release command (or `psql`) asks for it, and never typed in a command | In `.env`, in `.env.staging` or any other file an AI session reads, in Render, in a chat, in the repository | [Rotating a secret](rotating-a-secret.md), "The tables' owner"   |
| `app_login`, the **website's login**                    | Your password manager, and Render's `PLATFORM_DATABASE_URL` setting                                                              | In a chat, in the repository                                                                                | [Rotating a secret](rotating-a-secret.md), "The website's login" |
| The sign-in service's **secret key**                    | Supabase's dashboard (API keys), and Render's `SUPABASE_SECRET_KEY` setting                                                      | In a chat, in the repository                                                                                | [Rotating a secret](rotating-a-secret.md), "The sign-in key"     |
| The worker's login (later), `worker_login`              | Your password manager, and the worker's own Render setting                                                                       | Shared with the website                                                                                     | As `app_login`                                                   |
| Render and Supabase accounts                            | Your password manager, with two-step sign-in                                                                                     | Shared, or given to an AI session; no Render API key kept                                                   | In each service's account settings                               |

## Later: the worker's own login

The first test copy runs **without the worker**. When the worker is added, it gets a login of its own, in this order:

1. Section 3 first (change 0031 must have made `queue_owner`). Run what follows as the tables' owner (`postgres`), in the dashboard's **SQL editor**: it may give `queue_owner` away because its own change made that role.
2. Make the worker's login and give it the website's role and the queue's, with nothing else (step 4 adds the sign-in store):

   ```sql
   create role worker_login login;
   grant app_user, queue_owner to worker_login;
   ```

3. Set its password with `\password worker_login`, as in step 4, and save it as "test copy: worker_login".
4. Give it the sign-in store, as step 5 gave the website's login (the worker's nightly tidy of the sign-in store, step 2.91, works through it):

   ```sql
   grant sign_in_store to worker_login;
   ```

5. On the worker's own Render service (a **background worker** from the same image, its Docker command `node --disable-warning=ExperimentalWarning apps/worker/src/main.ts`), set these, and nothing else:
   - `APP_ENV`, `PUBLIC_BASE_URL`, `EMAIL_FROM`, `PLATFORM_DATABASE_CA` and `LOG_LEVEL`: the website's values (step 7). Without the first three the worker refuses to start and names them; without the certificate it cannot check the database.
   - `PLATFORM_DATABASE_URL`: as the website's (step 7), with `worker_login` and its password in place of `app_login`'s.
   - `SUPABASE_URL` and `SUPABASE_SECRET_KEY`: the website's two values (step 2.133).

   Not `TRUSTED_PROXY`, `SESSION_SECRET`, `EMAIL_CALLBACK_SECRET` or `SUPABASE_PUBLISHABLE_KEY`: the worker does not read them. Then part 9.3's check.

Never give `queue_owner` to `app_login`, to `app_user`, or to any role `app_login` holds. The website refuses to start with a login that holds `queue_owner` (it names the statement that takes it away, `revoke queue_owner from …`), and the worker refuses to start without it (`grant it queue_owner`), so the two are never the same login. The worker's first start makes the queue's tables; it starts again after that.

## What the supervised session must prove (not verified until then)

Each step above, in order, as it says; in particular that the website refuses to start while "Confirm email" is off or before step 5, and starts after both.
