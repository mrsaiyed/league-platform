# The founder's walk of `walk-moving-faraj.md`, 2026-12-02 (no names)

Relayed by the founder's local session (Windows, build branch at 49b08e08a, the real export left on the founder's computer, nothing copied into the repository). The founder stopped after step 4. Their own words are in `docs/build/STAGE-2.md`, section "Faraj as the founder knows it".

## What the founder wants next

1. The next test: (a) Faraj properly: the Faraj look (theme, colors, background) and its sections, awards and trophy as on farajleague.org, all editable in the admin; then (b) a completely new league like TCSAAL, with more moving parts and a different look, set up by a preset where possible.
2. No more partial walks until that is ready.
3. An editor for the site's look in the admin, on a mirror of the real site: add and place blocks (the trophy on the home page or the awards page; the champion scorecard in several places, as Faraj has it), background color and theme. P5 §4 says "no free-form positioning": settled by S-297.
4. Playoffs apart from the regular season: regular-season records without playoff games, the playoffs on their own, a bracket for the playoff week.
5. Champions and season awards at the season's end as on the old site: Championship (with roster), MVP, Scoring Leader, Playoffs MVP, Defensive Player of the Year.
6. Liked: the statistics ("minutes arent counted but we could filter to it i like it").

## Steps not as the page says

- Start: the hand-over is README.txt, faraj_schema.sql, faraj_data.sql, faraj_data.json and two tools, not `hand_over.json`. The file that works is `faraj_data.json` (T-591). The walk page, `transfer-faraj-history.md`, `run-it-locally.md` and the scripts' usage lines should name it; the folder form does not suit files loose in Windows' Temp folder.
- Step 1: about 50 blocks of "Warning: A Node.js module is loaded ... not supported in the Edge Runtime" / "Ecmascript file had an error" (Next.js 16.4.6 Turbopack, instrumentation of `apps/web/src/instrumentation.ts`) bury the transfer report as soon as a page opens; "had an error" reads as a failure. The site works.
- Step 2: as the page says. Made 2 seasons, 4 divisions, 12 teams, 57 people, 86 roster places, 42 games, 42 results, 11 awards, 4 sponsors; 0 already there, 0 skipped. Not placed: media_items, media_slots, game_logs, content_blocks, 4 sponsor logos. 3 week-8 games got a worked-out day; 1 scored forfeit; 29 people linked across seasons; 2 people of one name kept apart. No award name unmatched (step 5 not walked).
- Step 4: the page never warns that the league will not look like Faraj; it should say near the top that this walk checks the history, not the look.
- Step 4, a real gap: playoff games count in the regular-season records. On the old site Fall 2026's standings are the 5 regular-season games and week 7 is the playoffs (two semifinals and the championship). "playoff" appears nowhere in `packages/core`. The old site marks playoff weeks in `content_blocks` (`playoffs_by_week`), not brought. Players' totals likely differ too (the old site keeps regular / playoffs / all apart).
- Steps 5 to 8 were not walked. The founder let the local session read real names on screen; nothing with names was sent anywhere.
