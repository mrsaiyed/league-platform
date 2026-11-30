# The tail: what every helper of 2026-11-29 (the sixth Opus lead) is told. Read it first.

1. The rules in `/home/user/league-platform/.local/brief-common.md` (18 rules) are yours. Read them whole before anything else, then `CLAUDE.md`.
2. Every command starts with `. /home/user/league-platform/.local/env.sh && cd <your lane's folder> &&` (your brief names the folder). Never work in the main folder `/home/user/league-platform` unless your brief says so.
3. Every long command gets a timeout (a browser test 600000 ms; `npx vitest run apps/web/src/server` 590000 ms).
4. `scripts/fence-filter-check.mjs` takes file names WITHOUT `.ts`, never paths, never no names (a bare run is a 45-minute sweep).
5. GitHub runs a committed-secret scan: a made-up value you add goes in `scripts/secret-scan-allow.json` by exact text; run `node scripts/secret-scan.mjs` before your last commit.
6. Run only your lane's browser tests (the ones that open the screens your lane changed), never the whole chain. GitHub is the gate.
7. When your lane adds a free-text form field: add it to `harmful-text-test`'s FIELDS list and run that test. When it adds a core command: `npm run build:web`, then `node scripts/page-size-budget.mjs`.
8. A live site's weakness is never written into the repository (rule 18).
9. Break the code by hand once under each new test, see the test fail, then put it back.
10. Every race case proves both sides met (a case that would also pass with two calls one after the other fails by name: "did not race").
11. Never change an existing health or status address; add a new one.
12. A fix brief's tests are the whole package's tests, not only your own files'.
13. A new browser-test helper goes in `HELPERS` and in the pinned list of `tests/web-browser-chain.test.mjs`.
14. You never push. Commit on your lane's branch only. Each commit message ends with these two lines:
    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
    Claude-Session: <your own session address>
15. A product question your step needs and nobody settled: answer it as CLAUDE.md says, write it as a pending decision "Decided for you" with the reason, build on it, and name it in your report.
16. Report in at most 12 lines: what is done, what is not, what the next helper must do, the numbers you used, the newest commit.
