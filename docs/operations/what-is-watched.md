# What is watched, and who is told

> **Nothing here is switched on yet.** The Sentry account and the uptime checker's account are the founder's: no builder or unattended run makes or touches one (step 2.209). This page says what will be watched once they exist, and at what point a phone rings (T8 §7, T-159). Until then the programs write their own log lines and, with `ERROR_REPORTS=log`, one scrubbed line for each error (T-651).

Every figure is marked. **measured**: read from this repository's code or tests on 2026-11-29, so it is what the programs do today. **to confirm**: a vendor's own description, or a figure we chose and have not yet seen work; it is checked against the vendor's page at sign-up, and against real use on the test copy, before anyone relies on it.

## The outside checks (T8 §7)

An uptime checker outside our host asks each of these every minute (to confirm: the free plans of most checkers ask every 3 or 5 minutes).

| What is asked                                      | Healthy answer                                                                     | Mark                                                                            |
| -------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Our home page                                      | 200 within 10 seconds                                                              | to confirm (the 10 seconds)                                                     |
| One league's home page                             | 200 within 10 seconds                                                              | to confirm (the 10 seconds)                                                     |
| The web app's health check                         | 200 when it started and its database answers now; 503 otherwise (T-286)            | measured (`apps/web/src/server/health.ts`)                                      |
| The worker's health check (`WORKER_HEALTH_PORT`)   | 200 while its queue looked at the jobs table in the last 60 seconds; 503 otherwise | measured (60 seconds: `heartbeatMaxAgeMs` in `apps/worker/src/start-worker.ts`) |
| One check for both programs (part 2 of step 2.209) | The web app's health answer also carries the worker's last beat and the queue      | to confirm (not built yet)                                                      |

## The phone alerts (T-159)

| Alert                          | Rings when                                                                                            | Mark                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| The site is down               | Two outside checks in a row fail (so about 2 minutes at one check a minute)                           | to confirm                                                    |
| Error rate spiking             | More than 20 error reports in 5 minutes, or a new kind of error during a game                         | to confirm                                                    |
| A job waiting too long (T-142) | Any job has waited more than 10 minutes                                                               | to confirm (10 minutes is T-142's; not measured until part 2) |
| A job failed for good (T-142)  | Any job lands in the failed list: each one is an error report (`JobFailedForGood`)                    | measured (`apps/worker/src/worker-log.ts`)                    |
| The queue lost its database    | The worker writes `worker.queue_lost_database` once, and `worker.queue_database_back` once it is back | measured (`queueDatabaseWatch`, T-652)                        |
| Database nearly full           | The database passes 80% of its plan's size                                                            | to confirm                                                    |
| Bounce rate rising             | More than 4% of a day's emails bounce, or any spam complaint                                          | to confirm                                                    |

## The dashboard's numbers (T8 §7, T-151)

Each scaling step of T8 §3 is taken only when its number says so (T-151). The dashboard shows:

| Number                           | Step it triggers (T8 §3)                     | Mark                                                             |
| -------------------------------- | -------------------------------------------- | ---------------------------------------------------------------- |
| Page speed                       | none alone; compared with T8 §8's budgets    | to confirm (where it is read from)                               |
| Error rate                       | the "error rate spiking" alert               | to confirm (Sentry's own count, once the account exists)         |
| Web servers busy                 | over 70% for a sustained time: add a copy    | to confirm (the host's own graph)                                |
| Database busy                    | over 60% for a sustained time: a larger size | to confirm (Supabase's own graph)                                |
| Oldest waiting job, jobs waiting | waiting past their targets: add a worker     | to confirm (part 2 of step 2.209 puts them in the health answer) |
| Live connections                 | near the plan's limit: the next plan         | to confirm (Supabase's own count)                                |
| Email bounce rate                | the "bounce rate rising" alert               | to confirm (Resend's own count)                                  |

## Each outside service: its limits and price, as its vendor describes them

All of this is **to confirm** at sign-up against the vendor's own page: prices and limits change, and none of these accounts has been opened by us. T1 budgets $0 to $30 a month for Sentry and the uptime checks at first (to confirm).

| Service                 | What it is for             | Free plan, as described                                  | First paid plan, as described         | Mark       |
| ----------------------- | -------------------------- | -------------------------------------------------------- | ------------------------------------- | ---------- |
| Sentry                  | error reports              | one person, about 5,000 errors a month, kept 30 days     | about $26 a month, kept 90 days       | to confirm |
| An uptime checker       | the outside checks above   | about 10 to 50 checks, every 3 to 5 minutes              | about $7 to $25 a month, every minute | to confirm |
| Render (the host)       | the web app and the worker | a free web instance that sleeps when idle; logs for days | about $7 a month per instance         | to confirm |
| Supabase (the database) | the database and sign-in   | 500 MB of database; a project paused after a quiet week  | about $25 a month, 8 GB               | to confirm |
| Resend (email)          | league email               | about 3,000 emails a month, 100 a day                    | about $20 a month, 50,000 emails      | to confirm |

## How long logs and reports are kept (T-86, T-650)

Logs and error reports are kept **90 days at most**, then deleted (T-650): Sentry's retention set to 90 days or less; logs on the host for its own window, and, once a log store is signed up, streamed there with its retention set to 90 days. Neither ever holds a name, an address, a token, a cookie, a password, an internet address or a request's body: the scrubber in front of the reporter and the logger removes them (`packages/observability`, T-86). Both are to confirm at sign-up.

## The game-night watch (T-160)

For each of the first leagues' first few game days, someone on our side has this page's dashboard open during the games, and the phone alerts on. The line for step 2.82's game-night checklist:

- Before the first game: open the dashboard and the error reports, check both health checks answer 200, and keep the phone with its alerts on until the last game is decided.
