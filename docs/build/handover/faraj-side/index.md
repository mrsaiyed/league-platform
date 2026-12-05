# Faraj side by side: the old site and ours (step 2.300, part a)

For the founder, on a phone. Each pair is the same page of the same made-up league: on the left
the old Faraj site (drawn from its own public code on this computer, never from farajleague.org,
with made-up teams and people in place of its database), on the right our product today, after
the same made-up rows were brought in by the transfer. Every name is invented. Pictures of real
people and real sponsors' logos on the old site are grey boxes. Long pages are cut at about four
phone screens (two laptop screens).

Made again with `node docs/build/handover/faraj-side/shoot.mjs <old site's folder>` after a build.

## The league in the pictures

Six teams in two conferences (North, South), two seasons. Practice Season 2 has five regular weeks
(each team plays the other five once) and a playoff week 6: two semifinals and the final. Hilltop
Foxes won the final. Weekly awards every week; champion, MVP and scoring leader on the last week,
Playoffs MVP and Defensive Player of the Year as the old site keeps them.

## Home

| Phone (390)                  | Laptop (1280)                 |
| ---------------------------- | ----------------------------- |
| Old: ![](old-home-390.png)   | Old: ![](old-home-1280.png)   |
| Ours: ![](ours-home-390.png) | Ours: ![](ours-home-1280.png) |

The old home: navy with gold and teal, Cinzel titles; a banner with the season badge, the league
mark, the title sponsor, the Arabic line and its English, and the "Reigning Champs" plate; a
"Season complete" strip naming the champions; four number tiles; the last week's games drawn as a
bracket (two semifinals, then the championship); standings by conference with records of the
regular season only (4-1); the week's award; the five season awards with the champion's roster and
captain; the trophy last. Ours: our own dark red and gold look; a banner with buttons, four number
tiles (different ones), recent results as single cards, standings, stat leaders, sponsors.

**The gap:** not Faraj's colors or fonts; no Arabic line, no champions plate or strip, no bracket,
no season awards, no trophy; our numbers count the playoff games (15 + 3).

**Since step 2.316** our Home and Awards pictures are redrawn (`shoot.mjs --ours`, Home whole):
the banner's "Reigning champions" plate, the champion as a card with a trophy mark and its roster as
a grid of names, the bracket as game cards with scores and the winner marked, the week's awards
and the season's awards as cards with marks, the trophy as hanging banners. Still not the same:
the plate and the champion card name Practice Season 1's champion, because the two seasons come
in without start dates and so sort by name; Playoffs MVP and Defensive Player of the Year are not
brought (step 2.317).

## Standings

| Phone (390)                       | Laptop (1280)                      |
| --------------------------------- | ---------------------------------- |
| Old: ![](old-standings-390.png)   | Old: ![](old-standings-1280.png)   |
| Ours: ![](ours-standings-390.png) | Ours: ![](ours-standings-1280.png) |

**The gap, the one fault:** our standings count playoff games as regular-season games. The
champions are 4-1 on the old site and 6-1 on ours. The old site also shows seeds and its
tiebreak note; on a phone ours hides some columns behind a sideways scroll.

## Awards and the trophy

| Phone (390)                       | Laptop (1280)                      |
| --------------------------------- | ---------------------------------- |
| Old, top: ![](old-trophy-390.png) | Old, top: ![](old-trophy-1280.png) |
| Old: ![](old-awards-390.png)      | Old: ![](old-awards-1280.png)      |
| Ours: ![](ours-awards-390.png)    | Ours: ![](ours-awards-1280.png)    |

The old awards page opens on the 3D trophy (a golden ball that turns as one scrolls, its plates
engraved with each champion), then the week's awards with a week picker, then the five season
awards. Ours lists every week's awards, newest first, as plain text.

**The gap:** no trophy; Champion, MVP and Top scorer arrive as awards of week 6, not as season
awards; Playoffs MVP and Defensive Player of the Year are not brought at all; no week picker, no
cards.

## A team

| Phone (390)                  | Laptop (1280)                 |
| ---------------------------- | ----------------------------- |
| Old: ![](old-team-390.png)   | Old: ![](old-team-1280.png)   |
| Ours: ![](ours-team-390.png) | Ours: ![](ours-team-1280.png) |

The old site has no page per team: the Teams page is a grid of cards (emblem, record, seed), and a
team's roster opens beneath its card with the captain marked. Ours gives each team its own page.

**The gap:** the look, and the grid with the roster opening in place (a block option, not a
fault). Whether our team page marks the old site's captain was not checked here.

## What this does not show

Not checked here: the schedule, stats, media, about and sponsors pages; the phone menu drawer; the
admin. The old site's 3D trophy is drawn by the computer's software graphics, so it may look
slightly flatter than on a phone. The block list and the Faraj design values are in
`docs/design/faraj-ready.md`.
