# T2 — Repository and code structure

[Spec home](../README.md) · Decisions T-20 to T-34

Where every kind of code lives and the rules between the parts. The aim is that a new developer (or an AI assistant) can find where a change belongs in a minute, and that a change in one area cannot quietly break another.

## 1. One repository

**T-20 (agreed, delegated): everything lives in this one repository**, organized as npm workspaces with a single lockfile, as it is today. Two things we run (`apps/`) share a set of libraries (`packages/`).

```text
league-platform/
  apps/
    web/                 The website: public pages, admin, tracker, API
    worker/              Background jobs: reminders, recaps, imports, schedule generation
    live-stats/          The Al-Hadi tracker, kept running untouched beside the platform (T-16)
    varsity-preview/, varsity-hosted/   Older experiments, kept until retired (T-15)
  packages/
    contracts/           The written shape of every input, output and stored document (Zod)
    core/                All business rules, organized in modules
    database/            All SQL: typed queries, transactions
    sports/              Rules of each sport (basketball today); pure logic, no database
    site/                The sections a league page is built from, and the page renderer
    ui/                  Shared buttons, forms, tables; design tokens
    emails/              Email templates
    providers/           Adapters to outside services (server only): sign-in, email, payments, files, live updates (publishing; pages subscribe through apps/web, T-233), travel (places and miles, with the bundled US ZIP and town tables, T-1091, T-1092)
    observability/       Logging and error reporting with no personal content; our own, no logging library (record 109)
  supabase/
    migrations/          Ordered SQL files that define the database. The only way the schema changes.
    seed/                The made-up demo league's files (its fixtures); the loader and the rest of its data are in packages/database/src/seed (`npm run seed`)
  tests/
    real-postgres/       Tests that need a real PostgreSQL server (record 092); most database tests sit beside their code in packages/database and run on PGlite (record 048)
    browser/             Tests that drive a real browser
    support/             Helpers the tests share
    *.test.mjs           Checks of the repository itself: scripts, workflows, the pinned lists
                         (load/, load test scripts, comes with the load tests, T8 §9)
  scripts/               One-off and maintenance scripts (for example the Faraj transfer)
  docs/
    specs/v1/            This specification
    architecture/decisions/   Short records of technical decisions and why
    operations/          How to run, deploy, recover
  .github/workflows/     Automatic checks and releases
```

## 2. What each part may and may not contain

| Part                     | Contains                                                                               | Must never contain                                                      |
| ------------------------ | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `apps/web`               | Pages, screens, request handling, wiring                                               | Business rules; SQL                                                     |
| `apps/worker`            | Job startup and dispatch                                                               | A second copy of any rule                                               |
| `packages/contracts`     | Zod schemas and the types derived from them                                            | Database access; anything that reads settings or secrets                |
| `packages/core`          | Every decision the product makes: who may do what, what happens when                   | React, Next.js, SQL text, vendor libraries                              |
| `packages/database`      | Queries and transactions; the job queue and pg-boss (record 012)                       | Decisions; calls to outside services                                    |
| `packages/sports`        | Scoring engines, standings maths, stat formulas                                        | Anything about users, leagues, network or storage                       |
| `packages/site`          | Section definitions and the page renderer                                              | Private data; arbitrary HTML from users                                 |
| `packages/ui`            | Presentational components                                                              | Data fetching; knowledge of leagues                                     |
| `packages/emails`        | Templates that take data and return an email                                           | Deciding who gets what (that is in core)                                |
| `packages/observability` | The logger and the error reporter, both scrubbing personal content first (T-86, T-196) | Decisions; vendor libraries (the Sentry client is passed in by the app) |
| `packages/providers`     | One adapter per outside service                                                        | Business rules                                                          |

**T-21: dependencies point one way.**

```text
contracts  ←  sports
contracts, sports  ←  core
core (its interfaces)  ←  database, providers
contracts  ←  observability  ←  database, providers
contracts, ui  ←  site, emails
everything  ←  apps/web, apps/worker   (the only places where parts are wired together)
```

`core` states what it needs ("something that can save a game", "something that can send an email") as interfaces. `database` and `providers` supply them. So `core` can be tested with no database and no network, and a vendor can be replaced without touching a rule (T-14). An automatic check fails the build if any import breaks these directions.

## 3. Inside `packages/core`: modules

Each area of the product is one module.

| Module          | Owns                                                                    |
| --------------- | ----------------------------------------------------------------------- |
| `leagues`       | Leagues, programs, seasons, divisions, clubs, settings, features on/off |
| `access`        | Roles, invitations, permission checks                                   |
| `people`        | People in a league, linking to accounts, guardians, merging duplicates  |
| `registration`  | Forms, agreements, sign-ups, capacity, waitlist                         |
| `payments`      | Leagues' fees, refunds (stage 5)                                        |
| `billing`       | What each league has agreed to pay, and its limits (stage 5)            |
| `teams`         | Teams, rosters, placement                                               |
| `draft`         | The draft                                                               |
| `scheduling`    | Venues, slots, generation, publishing, brackets                         |
| `games`         | Game records, the scoring session, results, corrections                 |
| `standings`     | Standings, statistics, leaders (all calculated)                         |
| `site`          | Design, menu, pages, publishing, versions                               |
| `content`       | News, awards, sponsors, media                                           |
| `notifications` | What to send to whom; the inbox; preferences                            |
| `imports`       | Spreadsheet imports and exports                                         |
| `conversations` | Group chats: who is in them, messages, moderation (stage 4 onward)      |

Each module has the same layout:

```text
packages/core/src/modules/games/
  commands/        One file per thing that changes data
    record-play.ts
    end-game.ts
    reopen-game.ts
    set-final-score.ts
  queries/         One file per thing that reads data for a screen
    get-game-page.ts
    list-games-for-day.ts
  rules/           Pure logic with its tests beside it
  policy.ts        Who may run each command
  events.ts        What this module announces ("game finalized")
  ports.ts         What this module needs from outside (storage, clock)
  index.ts         The only file other modules may import
```

**T-22: a module is used only through its `index.ts`.** No module reads another module's tables or internal files. If `standings` needs a game's result, it asks `games`.

**T-731: an `index.ts` costs nothing for what is not used from it.** The web app (`apps/web/package.json`, `"sideEffects": ["*.css"]`), `packages/ui` and `packages/contracts` (`"sideEffects": false`, T-792) say that their modules do nothing when loaded but give their exports (the stylesheets aside), so the build leaves out of a page every browser component an `index.ts` exports and the page does not use. Without it the root layout, through the shell's and the staff frame's imports, sent every public page the tracker, the games area and the admin's forms (step 2.255). A module that must run when loaded, for its effect alone, is therefore a stylesheet or is named in that list.

**T-23: every change to data is a command, and every command has the same shape.**

```ts
endGame(context, input, deps) → result | error
```

- `context` says who is acting and in which league. It is established by the server from the session, never taken from the request body.
- `input` is checked against its Zod schema before anything else.
- The command checks permission (`policy.ts`), applies the rules, saves everything in one transaction, and records any follow-up jobs in that same transaction.
- It returns a typed result or a typed, expected error ("game already final"). Unexpected failures are thrown and reported.

Because the admin, the tracker, the worker and an import all call the same commands, a rule exists in exactly one place.

**T-24: things that happen afterwards are events.** `games` announces "game finalized". `standings` recalculates, `notifications` queues recaps, `scheduling` advances a bracket. `games` does not know they exist. Calculations that must be right immediately (standings) run in the same transaction; things that can wait (email) become jobs.

### Places and travel (step 2.351)

Where teams are and how far apart they are (P7 §2.1, S-19; the design is `docs/design/divisions-by-place.md`) is split like every outside service (T-14):

- **T-1091: the travel estimator.** `packages/core` declares, in the scheduling module's ports, `TravelEstimator.estimate(pairs)`: for a list of pairs of points it answers, for each, `{ miles, minutes, kind }`, where `minutes` is empty and `kind` is `straight-line` until a maps adapter exists. A list, not one pair at a time, so a paid "distance matrix" service fits later with one request a list and a cache per pair of places. `packages/providers/src/travel` supplies the straight-line adapter now: great-circle miles, the earth's radius 3,958.8 miles, no network. The rounding into words ("about N miles", under 10 whole, else to the nearest 5) is one helper in `packages/contracts`, used by every screen.
- **T-1092: the place finder and its tables.** `PlaceFinder.find(text)` answers a ZIP code or "Town, ST" with a point and the place's name, several choices for a town found in several states, or not found. Its adapter reads two tables trimmed from the US Census Bureau's Gazetteer files (ZIP Code Tabulation Areas, and Places), public domain as works of the United States government, kept as CSV in `packages/providers/src/travel/data/` with a README naming the source, the edition and the day fetched, written by `scripts/fetch-place-tables.mjs`, and pinned by a SHA-256 in a test. They are read once per server process, on first use, into memory; nothing a page sends to the browser imports them (the page-size budget, T8 §8, would fail). A point is found only when a place is saved (T-1093).
- **T-1106: the tables, trimmed and pinned.** `scripts/fetch-place-tables.mjs` takes the newest Gazetteer edition its folder lists (or `--year=`) and writes `us-zip-centres.csv` (`zip,lat,lon`) and `us-town-centres.csv` (`name,state,lat,lon`) to 4 decimals, sorted; a town's kind ("city", "town", "CDP") is dropped from its name and the name cut at its first comma; towns of one name in one state are all kept. The README beside them is written by the script (edition, day fetched, rows, sizes, SHA-256); `place-tables.test.ts` pins each file's SHA-256.
- **T-1107: the two ports and the finder's matching.** `PlaceFinder` and `TravelEstimator` are types in the scheduling module's `ports.ts`; the adapters are in `packages/providers/src/travel`. A ZIP is five digits (ZIP+4 is taken as its five); "Town, ST" needs the state's two letters and is matched without capitals, accents or full stops; a town alone is one place only when the whole country has one town of that name, else the choices, each with its state.
- **T-1108: the words.** `packages/contracts/src/travel-words.ts` holds `roundedMiles`, `aboutMiles`, `roughMinutesByCar`, `roughTimeByCar` and the two sentences a screen says once. The time is worked out from the miles as said (S-421), at 1.25 times the straight line and 45 miles an hour, to the nearest 5 minutes under an hour and the nearest quarter hour after.
- **T-1095: divisions suggested by distance** are a pure rule of the `leagues` module (`rules/propose-divisions.ts`), given the teams' points (or none), a table of miles between them, the number of divisions, whether sizes stay even, the long-trip figure, the teams that may not move (those with games) and which arrangement to give. Better is compared in this order: the longest trip in any division, then how many trips are past the long-trip figure, then the miles of all pairs added up. Each team in turn is the first seed of a farthest-first start; teams are placed most-decided first into the group whose farthest member is nearest; then swaps (and, with sizes free, single moves) are made while they improve it. The best start is arrangement 0, the next best 1, and so on, so the same inputs always give the same answer. Tested on the made-up association of the design (section 9) and with generated inputs (T-182): a suggestion is never worse, by the order above, than today's divisions when no team is fixed, and with sizes even no two divisions differ by more than one. Up to 200 placed teams a level.
- **T-1096: "Use these divisions"** is one command, `leagues.apply_division_suggestion`, with the season, the level (top or one parent), each group as an existing division id or a new name, and its team ids, plus the version of each team and division the screen read. All or none: a team moved, a version changed or a team with games since the suggestion refuses the whole save, and the screen makes the suggestion again. It writes through the existing division and team writers (as the import does, T-969), creates the new divisions, never deletes one, and is one activity-log entry naming each team moved. Groups are matched to existing divisions by the most teams shared, ties by the divisions' order.
- **T-1097: travel in placement.** `PlacementInput` (scheduling rules) gains an optional `travel`: each team's point and home venue, each venue's point, the long-trip figure, the school nights (days of the week) and the switches of P7 §4.1. Absent, generating is exactly as before (the existing tests hold). Present: a home team's home venue is tried first for its home games; who is at home in a pairing is chosen to spread each team's long away trips; a long trip is placed off a school night when a slot is free. Each is a cost beside the existing fairness costs, never a strict rule, so placement never fails for travel; what was not kept goes into the fairness report as an unmet rule with its reason. The fairness report gains, per team, long trips away and miles (away trips, there and back), and the generation's result lists "a gym in between" offers (T-847's document keeps them beside the report). Same inputs, same schedule.
- **T-1121: how placement weighs travel** (`rules/travel-placement.ts`, step 2.359). Games not locked are turned round, before placing, while that lowers (home − away)² plus twice (long trips made − long trips hosted)² over the two teams. On a date each game takes the earliest free slot at its home team's ticked home gym, else the earliest free slot, a venue that is nobody's home gym first; slots are not swapped between venues afterwards, and the home-and-away pass leaves a game at a home gym or with a long trip as it is. Games kept off school nights choose their dates first. The estimator is asked once for every pair of places. A bad long-trip figure or night is ignored, never refused. When travel leaves more games unplaced than the same inputs without it, the schedule without it is returned (S-430). The report's part is `report.travel`: per team long trips away, long pairings and season miles (exact; screens round, S-406), the unmet wishes, and the offers.
- **T-1098: travel figures are worked out when read**, never stored: a division's longest and usual trip, the suggestion and the team page's nearest and farthest are computed from the stored points on each request (24 teams are 276 pairs; 200 are under 20,000), except the figures of a generated schedule, which belong to its generation document like the fairness report.
- **T-1099: the dot picture** is an SVG drawn on the server by a component of `apps/web` (no library, no tiles): an equirectangular sketch with east–west scaled by the cosine of the middle latitude, dots pushed apart until none overlap, two initials a dot, the division's own color or a fixed palette that reads in light and dark, a 10-mile bar, and a label; the same facts are in the lists beside it.
- **T-1100: the travel settings** are declared like every setting (T5 §6): `travel.longTripMiles` (whole number 5 to 300, default 30) and `travel.schoolNights` (a list of days of the week 0 to 6, default empty, meaning off), both at the league level, changed with `league.settings`. The schedule maker's three switches are part of the generation request, as the fairness switches are.

## 4. Inside `apps/web`: pages map to addresses

The folders mirror the addresses in [P2](../product/P2-leagues-and-urls.md).

```text
apps/web/src/
  app/
    (platform)/                    Our own pages
      page.tsx                     /
      find/  start/  signin/  help/  contact/  terms/  privacy/
      account/                     /account, /account/inbox
    [league]/
      layout.tsx                   Loads the league, its design and menu once
      (site)/                      The league's public site
        page.tsx                   /{league}
        schedule/  standings/  stats/  register/  my/  news/
        teams/[team]/  players/[player]/  games/[game]/  clubs/[club]/
        awards/  draft/  media/  sponsors/
        [...path]/page.tsx         Custom pages, and /{program}/... in multi-program leagues
      admin/                       /{league}/admin and every area under it
        registration/  people/  teams/  schedule/  games/  standings/
        site/  messages/  season/  settings/
      score/[game]/page.tsx        The tracker
    api/
      v1/                          JSON endpoints (tracker, calendar feeds, exports)
      webhooks/stripe/  webhooks/email/
  features/                        Screens too large for one file
    tracker/  site-editor/  schedule-builder/  draft-board/  registration-form/
  server/
    context.ts                     Turns a request into "who, which league"
    league-gate.ts                 Shown, not found, forwarded or "no access", for each league page
    container.ts                   The one place adapters are plugged into core
    startup.ts                     Checks settings and the database login before serving anyone
    actions/                       Thin wrappers that call core commands
  proxy.ts                         Hands the pages the address exactly as it arrived
  instrumentation.ts               Starts the app once, before the first request, on Node.js only
  instrumentation-node.ts          The start itself, never read by the Edge build (step 2.301)
```

Our own top-level names (`account`, `find`, `start`...) are real folders, so they always win over `[league]`. The same list is the blocked list for league short names (U-7), kept in one file that both use.

**T-25: pages and handlers are thin.** A page asks a query for data and renders it. A form action or API handler parses the request, builds the context, calls one command, and formats the answer. If a page file contains an `if` about league rules, it is in the wrong place.

**T-232 (agreed, delegated): how the shell answers a league page** ([record 020](../../../architecture/decisions/020-the-web-app-shell.md)). Next.js 16 with React 19. A request is worked out once (its league, and what the signed-in person holds there); each page then answers shown, not found, forwarded or "you do not have access" (403). Every page checks, because Next.js does not draw a layout again between pages under it; layouts never refuse. Which admin areas a person sees, and who sees a draft or suspended league, are rules in core. Since step 2.217 (T-980, [record 108](../../../architecture/decisions/108-refused-pages-drawn-by-the-server.md)) the proxy sets the gate's refusal status and the league layouts draw its screen on the server, so it shows without scripts. Local work and tests run on a made-up stand-in; staging and production check the database login role (T-60) before serving anyone.

**T-26: two ways in, one set of commands.** Admin screens submit through server actions. The tracker and anything that must work offline or be retried uses versioned JSON endpoints under `/api/v1`. Both end at the same command. An endpoint about one league sits under `/api/v1/leagues/{leagueId}/...` ([T-229](T4-tenancy-auth-security.md)).

**T-271 (agreed, delegated): how a form's answer travels** ([record 067](../../../architecture/decisions/067-how-a-forms-answer-travels.md)). Never in the address. A refused save is answered in the response to the post itself, drawn from the posted values: every field keeps what was typed, the wrong one is marked and its sentence sits beside it, naming it (A-4). A save is answered with a one-time notice (which thing, and a message key; never typed data), read once as the screen is drawn, so a reload shows nothing old; with scripts off by post-redirect-get, with scripts on by drawing the form's own screen again in the answer to the post. A repeated post of the same form (its one-time token and what it held) is the same request and gets the first answer, so a double tap saves once and is never answered "someone changed this". An admin's confirm question (postpone, cancel, forfeit, put back on its date) has a wait (T-304): the server keeps when the question was first asked, with the asking form's one-time token; its "Yes" is taken from one second after that, and a "Yes" sooner asks the question again without starting the wait again.

## 5. Sections of a page

Each section type from [P5](../product/P5-site-customization.md) is one folder:

```text
packages/site/src/sections/standings/
  schema.ts        Its options and their limits (Zod)
  load.ts          Fetches the public data it needs, for a given league and season
  view.tsx         Renders it
  editor.tsx       Its options panel in Edit site
  index.ts         Registers it: name, icon, default options, which feature it belongs to
```

Adding a section type is adding a folder and one line in the registry. No other code changes ([T5](T5-customization-engine.md)).

## 6. Rules for all code

- **T-27: no league is ever named in code.** A check fails the build on anything like `if (league.slug === 'farajleague')`. Differences between leagues are data.
- **T-28: no query without a league.** Every function in `packages/database` that touches league data requires a league ID argument; there is no way to call it without one. The database enforces the same thing again underneath ([T4](T4-tenancy-auth-security.md)). The narrow lookups of T-221 are the only exceptions, each one owner-run function; one of them, the leagues of the signed-in account (T-269, record 066), is the product's one read across leagues for an ordinary person, and it is by account, never by a league id from the request.
- **T-29: what goes to the browser is chosen, not leaked.** Queries return objects built field by field for their screen. A new private column is invisible to every screen until someone deliberately adds it.
- **T-30: settings and secrets are read in one place** at startup, checked against a schema, and the app refuses to start if one is missing. Secrets never appear in browser code; a build check confirms it.
- **T-31: naming.** Files are `kebab-case.ts`. One command or query per file, named for what it does (`end-game.ts`). Tests sit beside the code as `end-game.test.ts`. Database tables and columns are `snake_case`.
- **T-1032 (agreed, delegated): a command is tested by a test beside it, or by a database test that imports it** (step 2.334). Grouped database tests under `packages/database/src/stores/` prove many commands against the real schema; those commands need no second file beside them. What is not allowed is a command or read that no test imports: `tests/command-tests.test.mjs` fails if a file under `packages/core/src/modules/*/{commands,queries}` is imported by no `*.test.ts` in `packages`, `apps` (an import through an `index.ts` does not count; the test names the file). It has no named exceptions today.
- **T-32: strict TypeScript settings**, no `any`, no ignored errors without a comment saying why.
- **T-33: size is a signal.** A file past about 300 lines, or a command doing three separate things, gets split.
- **T-34: every address is built by one function, and the league a request is for is worked out in one place.** No page or email writes `/{league}/...` by hand; it calls one helper (`leagueUrl(league, 'schedule')`). `server/context.ts` is the only code that turns a request's host and path into a league. Today both read the first part of the path. Switching to `farajleague.oursite.com` (U-13) or to a league's own domain (U-2) changes those two places and nothing else. A check fails the build on a hand-written league address.
- **T-276 (agreed, delegated): a list that many changes add to is kept so two changes rarely touch the same lines** ([record 072](../../../architecture/decisions/072-lanes-do-not-collide-in-shared-lists.md)). Where it is cheap, it is one file per entry or per area that an index gathers: the web app's browser tests are the files in `tests/browser` themselves, the interface text is one file per area in `packages/site/src/messages/en/` that `en.ts` joins, the two-league harness's cases are files by area. Otherwise its entries are in alphabetical or ID order and a new one goes in its place, never at the end (core's `commands.ts`; the imports of the role matrix, the web app's ports and the stand-in's ports). Where entries lean on what is beside them, they stay grouped and a new one goes in its group beside the ones like it, never at the end: the role matrix's rows by area, the web shell check's cases by page. Decision rows wait in a file per decision until the lead folds them into `DECISIONS.md` ([T9](T9-quality-and-maintainability.md) section 13).
- **T-744, T-746 (agreed, delegated): a command that skips a rule is reached by no name.** Core's `commands` is the list a command is looked up in by a job's or a request's name; a command made for one caller only (today `teams.add_history_to_roster`, the transfers' addition past the largest size and the lock date) is in `callerOnlyCommands` instead, called by import. The isolation, role and activity-words checks read both lists.

## 7. Worked example: adding "availability polls"

A league wants players to answer "are you coming Sunday?".

1. `supabase/migrations/`: a new SQL file creating `availability_responses` (with `league_id`).
2. `packages/contracts`: the shape of a response.
3. `packages/core/src/modules/teams/commands/set-availability.ts`, with its permission rule and test.
4. `packages/database`: the query that saves and reads responses.
5. `packages/core/src/modules/notifications`: include the question in the game-day reminder when the feature is on.
6. `apps/web`: a button on `/{league}/my` and a column on the captain's team page.
7. `packages/core/src/modules/leagues`: a feature switch so each league can turn it on.

Seven small, predictable places. Nothing in schedules, games, the site editor or any other league is touched.
