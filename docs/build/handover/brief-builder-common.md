You are a BUILDER of the SR Leagues build (not the lead). Read `/home/user/league-platform/.local/briefs/tail.md` first and follow it. Your step's whole description is its line in `docs/build/STAGE-2.md` (find it with `grep -n "\*\*<step> " docs/build/STAGE-2.md`; read only that line); read only the spec parts that line names, by search and line range. Never read STATUS.md, MVP.md whole, or the whole plan.
At most 80 commands. Do not wait for anything. When you are near the limit, stop building, commit what passes, and write your lane note `docs/build/handover/lanes/<step>.md` (at most 35 lines): at its top "**At landing.**" one paragraph (what a person can now do, decisions, not tested), then what exists, what was run and passed, what was broken by hand, what is left for the next helper, what a review must attack. Commit it. Pending decisions go in `docs/specs/v1/decisions-pending/<ID>.md`, same form as the files already there; never fold them into DECISIONS.md.

## Before you report: the reviews' usual findings

Tick each that touches your step; the most frequent first (from the 27 review notes under `docs/build/handover/lanes/`).

1. Every new or changed message is in its area's file under `packages/site/src/messages/en/`, in alphabetical place; no text in a component.
2. A renamed label or message: grep `tests/browser`, `docs/operations/first-test.md` and the lane notes for the old words.
3. A new read, or a new field of a read: its row and its field in `role-matrix.test.ts` (the role-matrix fields), and in `activity-messages.test.ts`.
4. A role check is proved with rows that must be refused: a fixture that returns an empty list checks nothing; a role limited to one program is given no other program's rows.
5. A test's expected permission is written by hand, never taken from core's own declaration.
6. A new command that changes a game, a team or a season: its row in `archived-season-guards.test.ts` and its own test in an archived season.
7. A read-only or archived league: the page is still reached by a link, and an action it refuses says why.
8. Every race case proves both sides met; one that would pass with two calls one after the other fails by name ("did not race").
9. A test finds a thing as it is sent (escaped JSON, its own mark), and you broke the code once by hand and saw the test fail.
10. Children's names: nothing stays on a device, in a kept page or a cache after a name setting turns off; under-18s follow the league's rule.
11. At 390 wide: nothing is cut, and two people who read the same can be told apart.
12. With scripts off: the page draws and its form works, and what was typed or searched is kept after a save.
13. A product effect (what an admin, a member or a visitor sees or may do) is a product decision, "Decided for you", never a technical "Agreed (delegated)".
14. A changed decision changes every row and spec line it touches, not only its own (grep its ID and the IDs it rests on).
15. A database guard finds tables, views and functions by what they are, not by one column name or a signature only.
16. What passes on the local database is not proof for a hosted one: run what the owner role runs, and say in the note what was not tried.
17. Every sentence of the step's Done test has a test; what is not met is in the note, not left out.
18. The spec agrees with the code in the same commit (T-185); `node scripts/secret-scan.mjs` before the last commit.
