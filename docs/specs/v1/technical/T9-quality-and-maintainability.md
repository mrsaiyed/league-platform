# T9 — Quality and maintainability

[Spec home](../README.md) · Decisions T-180 to T-201

This product will be built and kept running by a very small team, with much of the code written by AI assistants, for leagues that depend on it every weekend. That only works if correctness is checked by machines on every change and if the codebase stays one thing that is easy to reason about. This file sets the rules for both.

## 1. Where confidence comes from

**T-180 (agreed, delegated): confidence comes from automatic tests, a preview of every change, and small changes. It does not depend on the founder reading code.** The founder's review is of behavior: open the preview, try the thing, read the plain-language summary. Everything else is the checks below. This is stated outright because the founder is not an engineer and should not be the last line of defence for code correctness.

**T-181 (changed November 12): no outside engineer for now; every change is reviewed by a session that did not write it.** The founder's decision is that the technical lead reviews its own work, and that an outside review can be reconsidered when we get there. An author is the worst reviewer of their own code, because they repeat their own assumptions. So the review is done by a separate AI session that starts fresh, has not seen how the code was written, and is asked only to find faults: once on every change, and once across the whole foundation at the end of stage 1. Its findings are fixed or answered in writing before the change is merged. This is weaker than a second experienced person, and I say so plainly. The question of paying for outside eyes, on the code and on security, comes back before stage 5, when strangers' data and money arrive. My advice then will be yes.

## 2. Kinds of test

| Kind               | What it checks                                                                                                                      | Speed         | Where               |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------- |
| **Rule tests**     | Pure logic: the basketball engine, standings and tiebreakers, the schedule generator, permission rules, who receives a notification | Milliseconds  | Beside the code     |
| **Database tests** | Commands and queries against a real PostgreSQL, including its constraints and row-level security                                    | Seconds       | `tests/integration` |
| **Browser tests**  | Whole journeys in a real browser                                                                                                    | Minutes       | `tests/browser`     |
| **Load tests**     | The scenarios in [T8](T8-scale-reliability-operations.md) section 9                                                                 | Run on demand | `tests/load`        |

**T-182: rules with many possible inputs are also tested with generated inputs.** For the engine: any sequence of taps followed by undoing all of them returns to the start; a team's score always equals the sum of its players' points. For the schedule generator: for any valid set of teams and slots, no team is in two places at once and every team gets the right number of games. These catch the cases nobody thought to write down.

### The journeys that must always pass in a real browser

1. An organizer signs up, completes the four steps, adds teams, publishes, and the public site shows them.
2. A player registers, gets an account, closes the browser, returns, and is still signed in.
3. An admin adds a person by hand; the person claims the profile; their statistics are still attached.
4. A schedule is generated, adjusted, published, then changed; the affected people have a notification.
5. A full game is scored; a viewer's page follows it; the game ends; standings change; the recap is captured.
6. A scorekeeper loses connection mid-game, keeps scoring, reconnects; nothing is lost (T-123).
7. An admin edits the site, publishes, then restores the previous version.
8. A second league's admin tries each of the above against the first league and is refused.
9. Faraj's pages match the versions the founder signed off (T-103).

## 3. Checks on every proposed change

A change cannot be merged unless all of these pass. They run automatically.

- Formatting and code style.
- Structure rules: imports only in allowed directions (T-21); no league named in code (T-27); no SQL outside `packages/database`; no secrets in browser code (T-30); steps of the worker's jobs that are not commands are named only by the worker (T-226, record 014).
- Type checking in strict mode. **T-543:** the structure check refuses an explicit `any` in a TypeScript file and a `@ts-ignore` or `@ts-expect-error` with no reason written after it (T-32). **T-549:** also an `any` in a tuple or a conditional type and `@ts-nocheck`; a reason is four words or more, not only TODO or FIXME.
- Rule tests and database tests, including the two-league harness (T-65) and the role-by-command matrix.
- **T-292: database tests on a real PostgreSQL**, beside those on the in-process one: a throw-away server made on the computer from the programs it already has, this computer only, encrypted, with the roles of a hosted database (`npm run test:real-postgres`, [record 092](../../../architecture/decisions/092-a-real-postgresql-for-tests.md)). It fails, never skips, where no PostgreSQL is found. **T-1039:** GitHub runs it on every push, in a job of its own (`real-postgres` in `.github/workflows/ci.yml`, step 2.335), on the PostgreSQL GitHub's Ubuntu machines carry; the gate's workflow test (`tests/ci-workflow.test.mjs`) refuses a test script that no job runs, this one included.
- The public-field scan (T-81).
- A build of the web app and worker. **T-539:** the worker runs its TypeScript as it is, so its build is its own type check (`scripts/worker-check.mjs`), a step of its own. **T-538:** the built web app's browser files (`apps/web/.next/static`) are scanned for the test setup's made-up secret values and any secret shape (`scripts/shipped-pages-scan.mjs`). **T-540:** a second web build, with every secret setting the web app reads set to a made-up value of its own, is scanned for those values too (`scripts/secret-env-build.mjs`), so a setting the build writes into browser code is caught. **T-549:** the shipped-pages scan also reads the pages prerendered at build time (`.next/server/app`: html, `.rsc`, `.body`) and every `.rsc`; an answer made at request time is in no build output, so no build scan covers a setting a server component hands a client component then.
- The browser journeys (a fast subset on each change; all of them before release).
- **T-1057, T-1058: the main journeys on Safari's and Firefox's engines** (step 2.338). The browser kit opens the engine one setting names (`BROWSER_ENGINE`: `chromium`, the default, `webkit` or `firefox`). GitHub runs a job of its own for each of WebKit (Safari's engine, every iPhone browser's) and Firefox (`web-browser-engines` in `.github/workflows/ci.yml`), each installing its engine there only, on seven chosen browser tests: the public home and standings, a team page, a game page in every state, standings moved by a score, sign-in with a code, the scoring screen and Edit site, at 390 wide where the test has a phone size. A check only Chromium can make (CDP: two fingers at once, a slowed processor; Firefox has no mobile mode) is skipped on the other engines by name in the output, never the whole test; the gate's workflow test pins the two engines and that every name is a browser test.
- Speed and size budgets (T-161). **T-542:** the size budget of a public page (T8 §8, under about 200 KB of code since T-732: Next.js and React alone are about 161 KB) is counted compressed (gzip), as the code travels, for every public page of the built web app (`scripts/page-size-budget.mjs`); a page over it fails, unless the lead has parked it in `scripts/page-size-budget-allow.json` with a ceiling it may not grow past and a day by which it is looked at again. **T-549:** every public page is measured, signing in and up, confirming an account, an invitation and the not-found page among them. **T-548:** a parked ceiling is the measured size plus 2 KB, rounded up.
- Known-vulnerability scan of dependencies; scan for accidentally committed secrets. **T-536:** the dependency scan (`scripts/dependency-scan.mjs`) reads the root lockfile and `apps/varsity-hosted`'s own; it fails on a moderate or worse advisory in a package that ships (a production dependency, `next` among them) and lists, without failing, one in a test or build tool (a dev dependency). **T-537:** the secret scan (`scripts/secret-scan.mjs`) reads every tracked file; the made-up test values are allowed one by one, with a reason, in `scripts/secret-scan-allow.json`. **T-541:** a build tool whose own code ends up in what is served (vinext in `apps/varsity-hosted`) counts as shipped; an advisory the lead has parked is an exception in `scripts/dependency-scan-allow.json` with its reason and a day after which it fails again. **T-545:** an exception covers one advisory, by its id and the path of packages to it; any other advisory in that tree fails. **T-546:** the secret scan also reads every line added by the commits since the branch left `origin/main`. **T-549:** the secret scan has a shape for every secret setting the web app and worker read and for the common vendor keys, reads joined and escaped strings, skips only known binary kinds and flags `.envrc`, `.env-*` and `*.env`; an allow entry is the exact text of one finding, a private key whole.
- **T-183: migration safety**: a migration that drops or renames something in one step is rejected (T-49).

## 4. What "done" means for a feature

**T-184:** a feature is done when:

1. The decisions it rests on are marked **agreed** in [DECISIONS.md](../DECISIONS.md).
2. Its commands, permission rules and tests exist, and the automatic checks pass.
3. Every screen handles: nothing here yet, loading, an error, no permission, and (where relevant) offline.
4. It works at phone width and by keyboard alone.
5. Admin actions it adds appear in the activity log.
6. It has its help text.
7. If it involved a real trade-off, a short decision record is written.
8. If it changed behavior described in this spec, the spec is updated in the same change.

**T-185: the spec stays true.** These files are the description of the product. A change that makes them wrong fixes them at the same time, or it is not finished.

## 5. Decision records

Technical choices that are not obvious are written as a page each in `docs/architecture/decisions/`: what was decided, what else was considered, and what would make us revisit it. The choices in T1 became records in stage 1 (041 to 048). Stage 2's main choices each have one (step 2.82): where setting values are stored (019), the live updates stand-in and its browser half (021, 051), page cache labels (106), what the tracker keeps on the device (024, 054) and the two transfer formats (111).

## 6. Accessibility

- **T-186: the target is the WCAG 2.2 AA standard** for both league sites and the admin.
- Automatic accessibility checks run inside the browser tests on every major screen.
- Every page has its title from its first bytes, so a browser or screen reader never meets it untitled (T-275, T8 section 8); the browser tests read the raw HTML for it.
- Each major screen also gets a manual pass by keyboard and with a screen reader before release.
- League designs are checked for contrast when saved (T5 section 1).
- The tracker has large touch targets and does not rely on color alone (bonus and foul trouble are also shown as text).

## 7. Languages and places

- **T-187: English only at launch, but all interface text lives in message files from day one**, never inside components. Adding a language later is then translation work, not a rewrite.
- **T-188:** league content can be in any language and script, including right-to-left (Faraj's Arabic).
- Dates and times are shown in the league's time zone and a clear format; viewers in another zone see the league's time with the zone named. Every page writes a time through one helper (`apps/web/src/server/game-when.ts`, its device-safe part `game-when-form.ts`) in one form, "Sun, Nov 22, 6:00 PM" (**T-788**); a check (`one-time-form.test.ts`) refuses any other way of formatting a time outside it, and a time with a fixed zone anywhere. Each page with times names the zone once, "Times are Central Time (Chicago).", by the zone's name at the time shown (**S-209**).
- **T-189:** one currency per league, set when it connects payments.

## 8. Devices and browsers

- The two most recent versions of Chrome, Safari, Edge and Firefox; Safari on iPhones and iPads from the last five years; Chrome on Android from the last five years.
- **T-190:** the tracker is tested on real hardware before each stage is called done: an iPad, an Android tablet, an iPhone and an Android phone.

## 9. Dependencies

- **T-191: few and mainstream.** Each new dependency needs a reason written in the change that adds it.
- Versions are pinned. Updates are proposed automatically each week and merged when checks pass. **T-547:** Dependabot proposes npm updates (the root and `apps/varsity-hosted`) against the build branch, never `main`, and no GitHub Actions updates: a workflow change can reach the live tracker, so it is a release the lead makes by hand.
- **T-283:** a pinned release that an advisory names as vulnerable is left at once for the newest patch release of its line, without the usual two-week wait, changed by hand with the lockfile made again, never by a framework's own upgrade command or by what a tool's output suggests ([record 079](../../../architecture/decisions/079-next-js-off-a-release-with-a-known-hole.md)).
- Major versions of the framework are adopted within about six months of release, so we are never stranded on something unsupported.

## 10. Keeping the code healthy

- **T-192:** roughly a fifth of each stage is kept for tidying what the stage revealed.
- **T-193:** a shared abstraction is created the third time something is needed, not the first. Two similar pieces of code are fine.
- A short list of known shortcuts lives in `docs/` with why each was taken and what would trigger fixing it.
- **T-194:** code that is no longer used is deleted, not left "in case". Git remembers it.
- **T-1049 (step 2.331):** a shared style that places one of several controls in a row finds it by its kind and order among its own kind (the first button after the name, the last one), never by its place among all the row's children: a line added between them (2.292's sport and state on the account page) once drew "Leave this league" over "Admin". The first test's walk taps "Admin" at 390 wide and proves it.

## 11. Made-up leagues for testing

**T-195:** three seed leagues are maintained and used by tests, previews and demos:

- a Faraj-like league (6 teams, two divisions, draft, awards, sponsors, several past seasons);
- a demo league like Al-Hadi's: one team tracked live, the other games with final scores only;
- an association of size B, generated by script (T-162).

None contains real people.

_Stage 1 (step 1.21):_ stage 1 seeds two simple made-up leagues (`npm run seed`, data in `packages/database/src/seed/`): different designs, an owner, an admin and other members, one season, divisions, teams and people. The Faraj-like league, the Al-Hadi-like demo league and the generated association above come in later stages, as further entries of the same seed data. Until the design editor exists, a seed league's design is kept in the seed data, not in the database (T-185).

_Stage 2 (step 2.59):_ `npm run seed` loads three leagues. The two of stage 1 have their season under way: divisions, venues, teams, rosters, a published schedule, final scores and one game scored live through the tracker. The third is the demo-like league above, made up and shaped like a large association (not a copy of one): one program, a past 2025–26 season of ten weeks, four districts, 24 teams with results played from each school's strength, every game final, loaded through the product's own fixture import from `supabase/seed/demo-league/fixtures.csv` (which doubles as the template for real results) and put into weeks with the schedule builder's commands, and one team's games scored live, brought in by the tracker transfer from a made-up backup; every other team's players' statistics are for staff only. Only the tracked team and the five it played list players. This is what the league does not yet show as a real association's demo must: the five schools the tracked school played have their players listed on their own team pages, because the tracker's games name them; steps 2.219 (whether a roster is public) and 2.233 (the transfer brings the other side in as its team's totals) must land before a real association's league is loaded. The load reads no clock, so it is the same on any day. The web app's made-up database holds it when asked (`LOCAL_DEMO_LEAGUE=on`), since it adds seconds to every start. The Faraj-like league and the generated association are still to come.

_Stage 2 (step 2.260):_ with `LOCAL_SOURCE_EXPORT=<path>` (local and test only, with the made-up database, T-810) the web app's made-up database also holds a source export brought over: at start a draft league `practice-transfer` is made with league:make's own command (T-811) and the same transfer as `npm run transfer:source -- --apply` fills it. The transfer itself then leaves each season it brought ready to show (step 2.268, S-226, T-823), on the practice site as on a hosted database: the league's starting rules (here the league's first season's, the platform's defaults, not the options given to league:make; the practice page says so), its standings worked out, every season running, the export's current one also the league's current season, none finished. The practice site does nothing more (T-812, replaced by T-823).

## 12. What every command records

**T-196:** each command logs its name, league, acting account, how long it took and whether it succeeded, tagged with an ID shared by everything in the same request. When something goes wrong at 8 pm on a Sunday, the question "what happened to this game?" has an answer.

## 13. Working with AI assistants

- **T-197:** a `CLAUDE.md` file at the top of the repository states the rules of [T2](T2-repo-and-code-structure.md) and points here, so every AI session starts from the same structure and conventions. It is written in stage 1.
- **T-198:** work is done in small changes, one decision or feature at a time, each with its tests. A change too large to review by trying its preview is too large.
- **T-199 (changed November 12):** an AI assistant never marks a product or business decision agreed; only the founder does. The founder has delegated the technical decisions (the T files) to the technical lead. Those are marked "agreed (delegated)" after the review recorded in [DECISIONS.md](../DECISIONS.md), and the founder can reopen any of them. Since November 13, 2026, at the founder's instruction, the lead answers an open product question itself when the founder is away and marks it "Decided for you"; it becomes "agreed" only when the founder says so.
- **T-201: AI assistants work only on made-up data.** An assistant session never holds production secrets, never connects to the production database and never runs a command against production. Releases go through the pipeline. Anything that must be done by hand in production follows a written procedure ([T8](T8-scale-reliability-operations.md) section 11) and is done by the founder or the second person (T-166).
- **T-276 (agreed, delegated): builders working side by side do not collide in shared lists** ([record 072](../../../architecture/decisions/072-lanes-do-not-collide-in-shared-lists.md)). The web app's browser tests are the files in `tests/browser` themselves (`npm run test:web:browser` runs `scripts/run-web-browser-tests.mjs`: the exit test first, building the app, the rest in alphabetical order); a new test is its file and nothing else. On GitHub the gate runs as several jobs side by side (step 2.191): the checks, the unit tests, the web shell check, the tracker's browser checks, and the web browser tests in groups (`--group=<k>/<n>`: the tests whose places in the chain are k − 1 more than a multiple of n, the exit test always first in group 1), so a new test finds its group by itself and nobody edits the workflow to add one; `tests/ci-workflow.test.mjs` checks that the jobs together run all of `npm run verify`, every test script GitHub runs (`test:real-postgres` never ran there) and every command the single job ran, the scans included, under the same conditions, and GitHub's one result for the run is the gate's result. A builder's lane does not edit [DECISIONS.md](../DECISIONS.md): it writes its rows in `docs/specs/v1/decisions-pending/<ID>.md`, one file per decision, and the lead folds them in when the lane lands (`node scripts/fold-pending-decisions.mjs`), in the same commit as the spec change, so the decision and the spec still land together (T-185). The interface text is one file per area that one index joins (T-187), and every shared list keeps its entries in alphabetical or ID order, a new one in its place, never at the end.

## 14. Documents we keep

| Document             | For whom               | Where                          |
| -------------------- | ---------------------- | ------------------------------ |
| This specification   | Founder and builders   | `docs/specs/v1/`               |
| Decision records     | Builders               | `docs/architecture/decisions/` |
| Operating procedures | Whoever is on call     | `docs/operations/`             |
| Help articles        | Organizers and players | In the product                 |

**T-200:** help articles are written with the feature, as part of "done" (T-184), not afterwards. A step that builds a feature writes its article, and the "?" of A-10 opens it. Stage 5 does not write them: it gathers the articles already written into a public help section on our own front page, and writes any that a feature built earlier still lacks (T-994, [T10](T10-build-order.md) stage 5).
