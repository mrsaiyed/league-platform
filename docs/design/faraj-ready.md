# Faraj ready: the old site's blocks and look (step 2.300)

For the founder's walk of Faraj "as on farajleague.org" and for every builder of steps 2.301 to
2.312. Part a (this file's first three sections): the pictures, the block list and the design
values. Part b adds the mock screens of Edit site, the bracket and the season awards.

Read from the old site's public code (a read-only clone, never committed, never its database);
every name in the pictures is invented. Placing blocks follows S-297: a page is a stack of blocks,
added anywhere, removed, dragged within the stack (Move up and Move down on a phone); the same
block may stand on several pages and more than once.

## 1. The pictures

Old site beside ours, Home, Standings, Awards (with the trophy) and a team, at 390 and 1280 wide,
with the gap in plain words: [`docs/build/handover/faraj-side/index.md`](../build/handover/faraj-side/index.md).

## 2. The block list

Each part of the old site's Home, Standings, Awards and Teams pages, the block that draws it, its
options, and the pages it stands on in Faraj's starting documents. "New" is a block P5 §4 does not
list yet. The rows cover every row of F-1 (P9 §1) marked Setting or Option that stands on those
four pages.

| Old site's part                                                                        | Block                   | Options                                                                                                   | Faraj places it on                   | F-1 row                                       |
| -------------------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------ | --------------------------------------------- |
| Banner: season badge, league mark, title sponsor, Arabic line and its English          | Large banner            | Badge text, image or season logo, headline, a second line (right-to-left allowed), sponsor shown, buttons | Home (first)                         | Home banner; A logo per season                |
| "Reigning Champs" plate in the banner, opening the engraved card                       | Champion card (new)     | Current or chosen season; plate or full card; with roster and captain; with team photo                    | Home banner, Awards, champion team   | Champion card and champion team photo         |
| "Season complete · Champions" strip                                                    | Champion banner         | Current or chosen season; shows only when a champion is marked; with team photo                           | Home                                 | Champion card and champion team photo         |
| Four number tiles, each a link                                                         | Headline numbers        | Which numbers (teams, players, divisions, weeks played) and where each links                              | Home                                 | Home tiles                                    |
| Recent matchups; in a playoff week drawn as the bracket                                | Recent results          | How many; division or team; card style (Faraj's banded card); "bracket in a playoff round" on or off      | Home                                 | Home: recent matchups; Matchup cards          |
| Bracket: two semifinals, then the championship                                         | Playoff bracket         | Which stage; show scores; seeds                                                                           | Home (in its playoff week), Schedule | Standings with seeds                          |
| Standings preview by conference                                                        | Standings               | Compact or full; which division; which columns; seeds; tiebreak note; regular season only                 | Home (compact), Standings (full)     | Home: standings preview; Standings with seeds |
| Conference names and colours in the standings headers                                  | (Divisions setting)     | Not a block: each division's name and colour                                                              | every page                           | Two conferences                               |
| Recent awards (the week's)                                                             | Awards                  | Cadence round; latest only or a week picker; which awards; card style                                     | Home (latest), Awards (picker)       | Home: recent awards; Weekly awards            |
| MVP ladder under the weekly awards                                                     | Awards ladder (new)     | Which award; how many                                                                                     | Awards                               | Weekly awards …; MVP ladder                   |
| Season awards: Championship (roster, captain), MVP, Scoring Leader, Playoffs MVP, DPOY | Awards                  | Cadence season; which awards; Championship with roster and captain                                        | Home, Awards                         | Home: season awards; season awards            |
| 3D champions trophy, its plates engraved with each champion                            | Trophy display          | Style (3D, banner wall, simple list); plaque title; metal colour; name layout                             | Home (last), Awards (first)          | 3D champions trophy                           |
| Teams grid: emblem, record, seed; roster opens beneath with the captain marked         | Team grid               | Card style; record; seed; logo; roster opens in place or links to the team's page                         | Teams                                | Teams page                                    |
| Roster with captain and jersey numbers                                                 | Team roster             | Which team (or the page's team); jersey numbers; captain mark                                             | a team's page                        | Teams page                                    |
| Title sponsor in the banner and conference sponsors in the headers                     | Sponsors                | By tier; logo size; whose sponsors; inline (in a banner or header) or a row                               | Home banner, Standings headers       | Sponsors per season                           |
| Footer: league name, the Arabic line in English, Instagram                             | Social links and footer | Which links; a line of text                                                                               | every page                           | Media … Instagram button                      |

Rows of F-1 on these pages that are not blocks: the look (section 3), the menu and the phone menu
drawer (the menu editor and a setting), the season picker (core).

## 3. The Faraj design values

From the old site's style sheet. `midnight-gold` today is near but not these values; Lato is not
yet one of `designFontKeys`.

| Value             | Faraj                                                         |
| ----------------- | ------------------------------------------------------------- |
| Base              | dark                                                          |
| Background        | `#060f1a` (deep navy)                                         |
| Panel             | `#0e2535`                                                     |
| Text              | `#f5f0e8` (warm white)                                        |
| Primary           | `#c8a84b` (gold)                                              |
| Accent            | `#2fa89a` (teal)                                              |
| Titles            | Cinzel, capitals with wide letter spacing                     |
| Body              | Lato (light and regular)                                      |
| The champion card | Jost                                                          |
| Corners           | sharp (2 to 3 pixels)                                         |
| Cards             | outlined: a thin gold or teal line on the panel colour        |
| Section headings  | small teal words above, a gold title, a short gold rule under |
