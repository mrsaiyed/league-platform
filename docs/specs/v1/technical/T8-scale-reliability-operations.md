# T8 — Scale, reliability and operations

[Spec home](../README.md) · Decisions T-150 to T-168

How the product copes with "a league of any size", stays up, recovers from mistakes, and is run day to day by a very small team.

## 1. The sizes we design for

All figures are estimates used as design targets. They become claims only after they are measured (F-5, F-9).

| Size                      | Example       | Teams  | People  | Games a season | Live at once | Watching at once |
| ------------------------- | ------------- | ------ | ------- | -------------- | ------------ | ---------------- |
| **A. Small league**       | Faraj         | 6      | 70      | 30             | 1            | 200              |
| **B. Association**        | TCSAAL-sized  | 1,000  | 15,000  | 6,000          | 40           | 5,000            |
| **C. The whole platform** | 1,000 leagues | 10,000 | 200,000 | 100,000        | 100          | 20,000           |

For a sense of proportion: size C produces perhaps 30 million tap records a year. A single modern PostgreSQL server holds billions of rows. The data volume is not the hard part. The hard parts are busy moments (Friday night, a registration opening) and never letting one league slow another.

## 2. What makes it scale

| Mechanism                                                                                                                       | What it protects against                                 |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **Public pages are cached** at Cloudflare and cleared only when their data changes ([T5](T5-customization-engine.md) section 4) | A thousand visitors causing a thousand database reads    |
| **Standings and statistics are calculated when a result changes**, not when a page is viewed                                    | Expensive maths on every page view                       |
| **Live updates are pushed by a service built for it** ([T6](T6-live-stats-and-realtime.md) section 6)                           | Thousands of open connections on our own servers         |
| **Slow work happens in the worker**, never while a person waits                                                                 | An import or a big email send freezing the site          |
| **Our servers remember nothing between requests**                                                                               | Needing one big machine; we add identical copies instead |
| **Every query starts from a league and uses an index**                                                                          | One league's size affecting another league's speed       |
| **Every list is paged and every input is capped**                                                                               | A 15,000-player roster page, a 50 MB upload              |
| **Database connections are pooled**                                                                                             | Running out of connections as copies are added           |
| **Per-league limits and fair job sharing** (T-138)                                                                              | A big league's burst starving small leagues              |

**T-150:** each of these is in place from the first stage. They are cheap to build in and expensive to add later.

**T-907:** "every list is paged" is a check. Each query in `packages/database/src/queries` that reads many rows has a limit, a page, or a written reason beside it (`// Bounded: ...`, saying what keeps it small, such as "one game's box score lines"); `npm run check` fails one with none. **T-908:** a page asks for the names of the games it shows (and of the teams and seasons its pickers offer), never every team and season its league ever had; every page's header reads the crest alone.

## 3. What we do as load grows

| When we see                                     | We do                                                                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Web servers busy over 70% for sustained periods | Add a copy (a setting)                                                                                                         |
| Jobs waiting longer than their targets          | Add a worker (a setting)                                                                                                       |
| Database busy over 60% for sustained periods    | Move to a larger database size (a setting, minutes of slowdown)                                                                |
| Public reads dominating the database            | Add a read-only copy and send public queries to it                                                                             |
| `game_events` past roughly 100 million rows     | Split the table by month (a planned migration)                                                                                 |
| Live-update connections near the plan's limit   | Move to the next plan; beyond that, a dedicated push service                                                                   |
| One league far larger than all others combined  | Consider giving it its own database. The code already scopes everything by league, so this is a hosting change, not a rewrite. |

**T-151:** none of these steps is taken on a guess. Each has a measurement that triggers it, shown on a dashboard.

## 4. Reliability targets

| Target                                     | Value             | Notes                                                                |
| ------------------------------------------ | ----------------- | -------------------------------------------------------------------- |
| Site and tracker available                 | 99.9% of the time | About 43 minutes a month. Depends partly on our vendors.             |
| Most data that could be lost in a disaster | 5 minutes' worth  | Through continuous database backup                                   |
| Time to be running again after a disaster  | 4 hours           | Practised, not assumed                                               |
| A game in progress during an outage        | Not lost          | The tracker keeps scoring offline and sends when we are back (T-114) |

**T-152:** these are targets we publish internally and measure. We promise numbers to customers only in an association contract, and only numbers we have met for six months.

## 5. Backups and getting things back

There are three different kinds of "undo", for three different mistakes.

| Mistake                                     | Remedy                                                                                          |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| An admin deletes or changes the wrong thing | The bin (30 days), site version history, import undo, score correction. No involvement from us. |
| A bug of ours corrupts calculated data      | Rebuild standings and totals from the game records, which are never edited                      |
| The database is lost or badly damaged       | Restore to any moment in the last 7 days from continuous backup                                 |

- **T-153:** continuous ("point-in-time") backup is switched on before the first outside league joins. Daily backups alone would risk losing a whole game night.
- **T-154: a restore is rehearsed every quarter**: the production backup is restored into a scratch environment and checked. A backup that has never been restored is a hope, not a backup. The procedure is [restore the database](../../../operations/restore-the-database.md); `npm run rehearse:restore` rehearses it on this computer, comparing every table's rows, the fence, the grants and the structure, the functions, the sequences and the roles, a kind that read nothing failing by its name (T-670, T-675, T-677); a dump of ours names its schemas and dumps the sign-in data apart, and if that cannot be put back every account is claimed again by its owner's confirmed email (T-671, T-674, T-676); after a restore Supabase's own roles' rights are taken back (T-672); the page starts from which case you are in, and our own dump is made weekly while real leagues are on, in files named by their date (T-673).
- Uploaded files are stored redundantly by the provider and are included in the rehearsal.
- **T-155:** restoring one league from backup without touching the others is possible but manual. That is why the self-service remedies in the first row matter; they must cover nearly every case.
- Any league owner can export everything at any time (O-9), which is also their own backup.

## 6. Releasing changes

1. A change is proposed as a pull request. Automatic checks run ([T9](T9-quality-and-maintainability.md)) and a preview copy of the site is created.
2. Once approved and merged, it is deployed to **staging** automatically, where a short set of browser tests runs against it. **T-286** (record 082): staging starts only after its settings, its database login, the sign-in store's role and the sign-in service's email confirmation have each been checked, and every answer of a copy that is not production says "do not index" (a header, the page's own mark and `robots.txt`).
3. It is promoted to **production** with one action. New copies start, are checked, and take over from the old ones with no downtime.

**How it is done today (T-1008).** Steps 1 to 3 are the plan for when the platform has its own hosting and more than one person works on it. Until then there are no pull requests: work is built on a build branch, GitHub runs the checks on every push (T9), and `main` follows the build branch only through `node scripts/promote-to-main.mjs` (a plain fast-forward after the checks passed, never forced; T4 §9). The live Al-Hadi tracker is published from one fixed commit named in `.github/workflows/demo-pages.yml`, so moving `main` does not change it; changing that commit is a release of the tracker, made only by the lead in a session the founder started, and refused by the script when a game starts within 24 hours or began in the last 4. The platform's own test copy is released by hand (T-300, below).

- **T-156: every release can be reversed in minutes** by promoting the previous version. That works because database changes are always made so that the previous version still runs against them (T-49).
- **T-582 (step 2.211): each program knows which database changes it needs.** At start the website and the worker ask the database for the newest change it holds (`public.newest_migration()`, migration 0038, the one thing of the migration log the app's login may learn) and compare it with the newest file in the `supabase/migrations` folder they were shipped with. A database behind is refused in one sentence saying how many changes are missing and pointing to the release procedure; level or ahead starts, so going back to the previous version (T-156) still works.
- **T-157: unfinished features ship switched off** behind our own rollout flags (T-100), so releasing is routine and small. Today that flag is one list in code (T-289, [record 087](../../../architecture/decisions/087-nothing-unfinished-in-production.md)): every page of ours, every league page and every admin area is released or not built yet; in staging and production a page not built yet answers exactly as an address that does not exist and no menu or link leads to it, while local work and tests show everything.
- **T-158: no releases while many games are live.** The release step checks how many games are in progress and refuses above a small number unless overridden for an emergency fix.
- **T-300 (step 2.95, record 101): how this is done on the test copy until the steps above are built.** A person runs the release command at their own terminal with the migration login, which is never a setting on the host, its password typed when asked with the typing hidden, never on the command line: it counts the live games (the limit is 0, and `--go-ahead` overrides it, until T-127 is proved), applies the database changes ("applied on release", T-48) and, only when every one applied, names the commit, which the person then deploys by hand on Render, its automatic deploys off. Reversing (T-156) is deploying the previous commit by hand; the database is never taken back. The procedures are in `docs/operations/`: `releasing-and-going-back.md`, `render-test-copy.md`, `new-test-copy.md`, `rotating-a-secret.md` and `restoring-the-database.md`.

## 7. Knowing what is happening

- **Errors** from the web app, the worker and visitors' browsers go to Sentry, grouped and deduplicated.
  **T-651:** until the founder's Sentry account exists, both programs report through the setting `ERROR_REPORTS`: `off` (the default, nothing sent) or `log` (one scrubbed line each). Nothing personal is in a report or a log line (T-86): no address, token, cookie, password, internet address or request body. **T-653:** names are not recognised but removed by kind: in an error's words every quoted string, and in all text every database `=(...)` group and every URL's query, scrubbed before the text is cut to length; a bare name in free text can still pass, so code never puts one in a message. **T-650:** logs and reports are kept 90 days at most. **T-652, T-654:** the worker tells a lost database once, and its return once the connection has held 30 seconds; only a lost connection counts, at most one such pair in 5 minutes. What is watched, and at what point a phone rings: `docs/operations/what-is-watched.md`.
- **Uptime checks** every minute from outside: our home page, one league page, the health check of the web app, and the worker's heartbeat. **T-286:** the web app's health check answers whether it started and whether its database answers now, within seconds (record 082). **T-577:** it also says whether signing in is open or shut (still "ok" while shut, since the site serves visitors). **T-680 to T-684, T-690 (step 2.209 part 2):** that health check (`/api/v1/health`) stays about the website and its database, since the host's deploy gate waits for it; one outside check covers both programs at its own address, `/api/v1/health/everything`. It reads the worker's last beat (written to the database by the worker's own login only, at most once in 15 seconds, with pg-boss's own waiting jobs), the due waiting jobs of the jobs table and the oldest one's age, through one owner-run function that returns no league's or person's data, and answers 503 when the database cannot be read, the worker has not beaten for over 60 seconds, or a job of either kind has waited over 600 seconds (T-142's "job waiting too long"). Being public, it gives four fixed words and no count, age or time.
- **A dashboard** shows: page speed, error rate, database load, oldest waiting job, live connections, email bounce rate.
- **T-159: alerts go to a phone** for: the site down, error rate spiking, a job waiting over 10 minutes (T-142), database nearly full, bounce rate rising.
- **A public status page** shows current state and past incidents.
- **T-160: game-night watch for the first leagues.** For each early league's first few game days, someone on our side watches the dashboard during games.

## 8. Speed budgets

| Page or action                                    | Budget                                                    |
| ------------------------------------------------- | --------------------------------------------------------- |
| A league page on a mid-range phone on mobile data | Main content visible within 2.5 seconds                   |
| Our server's answer for a cached public page      | Under 300 ms, 95 times in 100                             |
| The same when not cached                          | Under 800 ms, 95 times in 100                             |
| Admin screens                                     | Under 1 second, 95 times in 100                           |
| Code sent to the browser for a public page        | Under about 200 KB (the 3D trophy excepted, T-102; T-732) |
| Tracker and live pages                            | As in [T6](T6-live-stats-and-realtime.md) section 10      |

**T-1092:** the bundled ZIP and town tables (about 2 MB of text) are read only by the server, once per process, into a few MB of memory; they are never part of a page's code, and the page-size check above proves it. Mile figures are worked out on each request (T-1098): a 200-team level is under 20,000 pairs, well inside the admin screens' 1-second budget.

**T-161:** these are checked automatically on every change for a set of sample pages; a change that breaks a budget fails its checks.

**T-275: a page's title and other metadata are never streamed** ([record 071](../../../architecture/decisions/071-page-titles-are-never-streamed.md)): every page sends them in the head of its first bytes, so a page's first byte waits for its metadata. Metadata therefore never reads slow data; a title that needs data reads it through the same cached read the page itself uses.

## 9. Load testing

- **T-162:** a script generates a made-up league of size B in staging.
- **T-163:** four scripted scenarios are run against it:
  1. **Ordinary browsing**: thousands of visitors moving between schedule, standings and team pages.
  2. **Friday night**: 40 games being scored at realistic tap rates with 5,000 viewers spread across them.
  3. **Registration rush**: 500 people trying to register for 100 places within five minutes. The pass condition is exact: 100 confirmed, the rest on the waitlist in order, nobody charged twice.
  4. **Big send**: an announcement to 20,000 people while a small league's reminders are due (T-146).
- Results are written up in `docs/operations/`. The scenarios are re-run before stage 6 is called done and before any conversation with an association.

## 10. Keeping costs in hand

- Spending alerts on every vendor account.
- **T-164:** usage is counted per league (emails, storage, live connections) both to enforce fair-use limits (B-4) and so we know what each kind of league costs us.
- Image uploads are resized and capped (T-80), since storage and bandwidth are otherwise the easiest costs to lose control of.

## 11. Written procedures

`docs/operations/` holds a short, tested procedure for each of: releasing and reversing a release; restoring the database; rotating a secret; suspending and restoring a league; handling a bounce or spam-complaint spike; granting support access; responding to an incident (T-84); and the game-night checklist.

**T-165:** a procedure counts as written only after someone has followed it start to finish.

A page followed as a drill on made-up data says so at its top and in a section "The drill" (what was done, found and not drilled), and a test proves every command it names exists (T-661). Step 2.82's rehearsal game checklist is a section of the game-night checklist, not a second list (T-662). An incident's dated record is kept in the founder's private notes, never in the public repository (T-660); for a league's data the founder tells each affected league's owner without undue delay (we aim at 24 hours from our knowing), so the league can meet its own duties, which may include telling an authority within 72 hours of its own learning; for the platform's own data (accounts, sign-in emails, logs) the platform itself may have to tell the authority and the people affected; US state laws and children's data may add duties; each league decides how to tell its people. This is what we do until the lawyer answers, not a legal result (S-160, LEGAL-BRIEF question 13).

A procedure that can be rehearsed with made-up data is rehearsed first by a kept command, so the supervised session meets nothing new but what only the real services can show: the new test copy by `npm run rehearse:test-copy` (step 2.207, T-301), which lists at the procedure's top what it cannot show. A rehearsal does not make a procedure followed.

**T-1036 to T-1038 (step 2.331):** every online half of a step and every founder line for the test copy is one ordered part of `docs/operations/new-test-copy.md`, its section 9 (live updates, email callbacks, the worker's sign-in store and keys, the start-up safety check, the sign-in limits, the restore, the figures, the uptime checker), and the rehearsal follows that order, doing each part this computer can and naming each it cannot (T-1036). A test fails when an open "Needs the founder" item that names the test copy names a step, a technical decision or an operations page the page does not (T-1037). On the test copy `SESSION_SECRET` and `EMAIL_CALLBACK_SECRET` are set with the other settings at its first start, `SUPABASE_PUBLISHABLE_KEY` only once "Allow public access" is off, and the uptime checker watches `/api/v1/health` until the worker runs, then `/api/v1/health/everything` (T-1038). Since step 2.340 the rehearsal also does parts 9.3 and 9.5: the worker started on its own login with the page's settings only, seen taking the queue's work through `/api/v1/health/everything` turning from 503 to 200 and stopped by its own process id, and a password reset followed by five wrong codes and the sixth try refused in the product's own words (T-1063).

## 12. When things outside our control fail

| Failure                            | Effect                                                                             | What we have done about it                                                                                                                                                                                                            |
| ---------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database provider down             | Site unavailable                                                                   | Trackers keep scoring offline; cached public pages keep showing at Cloudflare; status page updated                                                                                                                                    |
| Hosting provider down              | Same                                                                               | Same; the app is a standard container and can be started elsewhere                                                                                                                                                                    |
| Cloudflare down                    | Site unreachable                                                                   | Rare and short; DNS can be pointed straight at the host                                                                                                                                                                               |
| Sign-in service down at start      | Signing in shut; public pages served                                               | Asked again every 30 seconds; opens with no restart once it answers "on" (T-576, step 2.212)                                                                                                                                          |
| Sign-in service down while running | New sign-ins, sign-ups and codes refused with a plain message; public pages served | Nothing to restart: each request asks it again; the incident steps ([respond to an incident](../../../operations/respond-to-an-incident.md)). Not yet tried on the hosted service                                                     |
| Database full                      | Saving refused; pages can still be read                                            | An alert at 80% of the plan's size ([what is watched](../../../operations/what-is-watched.md)); move to a bigger plan (T-167)                                                                                                         |
| A key or password leaked           | Whoever holds it can act as that program or person                                 | Changed at once by the written procedure ([rotating a secret](../../../operations/rotating-a-secret.md)), then the incident steps; every environment has its own keys (T-30)                                                          |
| Something deleted by mistake       | A league's data gone from its pages                                                | Most deletions go to the bin and can be put back (T-45); history is only ever added to; otherwise a restore from backup ([restore the database](../../../operations/restore-the-database.md)), not yet rehearsed for one league alone |
| Email service down                 | Emails late                                                                        | Jobs wait and retry; inbox still works                                                                                                                                                                                                |
| Live-update service down           | Live pages update every 5 seconds instead of instantly                             | Automatic fallback (T-119)                                                                                                                                                                                                            |
| Payment provider down              | Paid registration paused                                                           | Registrations can be held as "payment pending"                                                                                                                                                                                        |
| A release of ours breaks something | Varies                                                                             | Reverse in minutes (T-156)                                                                                                                                                                                                            |
| **The founder is unavailable**     | Nobody can operate the business                                                    | See T-166                                                                                                                                                                                                                             |

**T-166 (agreed by the founder November 12): Saif Ghori is the trusted second person.** He can reach the vendor accounts and the written procedures through a shared password vault with emergency access. A product that leagues depend on every weekend cannot have a single person as its only point of recovery. Setting up the vault is a founder task during stage 1. Contact details are kept in the vault, not in this repository.

## 13. Open

**T-167** which paid tier of each vendor to start on (decided from prices at build time). **T-168** whether to pay for a second database region (not until an association contract requires it).

The estimates in section 1 are replaced by measurements after the first load test.
