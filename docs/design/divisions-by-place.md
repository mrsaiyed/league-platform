# Divisions and schedules that know where teams are (step 2.351, the design)

> **For the founder**
>
> 1. Look at the five pictures in "What it looks like", then read the ten lines under them.
> 2. One thing for you, no need to wait: **real driving times cost money.** The first cut measures miles in a straight line, worked out inside the product for free. Driving minutes from a maps service (Google or Mapbox) would cost roughly nothing to $50 a month for the first hundred leagues, and needs your account and card. Say if you want it; nothing waits for it.
> 3. Everything below "The rest is for the builders" is for the builders.

Nothing here is built yet. Steps 2.352 to 2.362 build it (`docs/build/STAGE-2.md`, section X).

**Your words** (2026-12-16, 18:15 UTC): "our scheduling for big leagues should be in depth. for example tscaal does a bad job even thought teams in the same leageu are close by they create a dvision where teams are an hour and a hlaf away which is not good so scheduling should take location into acccount for sure". So this design does two things, in this order: it helps an admin make **districts of near schools**, then it makes the **schedule** think about travel.

## What it looks like

All are mock screens of the made-up association "Larkvale" (24 invented schools in invented towns), in `docs/design/mocks/pictures/`:

1. Where a team is, on its settings page: `team-place-390.png`
2. Districts as they are, each checked for long trips: `division-check-390.png`
3. Suggest districts by distance, on a phone: `divisions-proposal-390.png`
4. The same on a laptop: `divisions-proposal-1280.png`
5. The schedule maker's travel, and a gym in between: `schedule-travel-390.png`

**The ten lines:**

1. Each team gets a place: its home gym, or a ZIP code or town the admin types. A team with no place is simply left out of the miles and named "no place yet".
2. Where a team is, and every mile figure, is for the league's staff only. It is never on a public page: a rec team's "home" can be someone's house.
3. Miles are worked out inside the product, in a straight line, and said as "about 25 miles". Driving is longer; the screens say so once.
4. The Districts page says each district's longest trip in plain words, and warns when one is past the league's "long trip" figure: "District 4: about 75 miles, Vantmesa Collegiate to Rushfennel STEM".
5. The long-trip figure is a league setting, 30 miles to start. The admin changes it.
6. "Suggest districts by distance": the admin says how many districts and whether sizes stay even; the product suggests groups of near schools, with each group's longest and usual trip.
7. Every school can be moved by hand. Nothing changes until the admin presses **Use these districts**. A school that already has games stays where it is.
8. A picture of dots shows where the schools are, one color a district, with no map behind it (a map would be a paid outside service).
9. The schedule maker plays each school's home games at its own gym, shares the long trips fairly, can keep long trips off school nights if the league wants, and shows each school's miles for the season.
10. For one long game it can offer a gym in between. Travel is weighed, never a wall: a schedule always comes out, and what could not be kept is listed.

---

**The rest is for the builders.**

## 1. A team's place

A team's place is, in this order:

1. **Its home gym.** A venue of the league chosen on the team's page ("Its home gym"). The venue's place comes from its ZIP code, a new field on the venue's form (Schedule → Venues), offered from the address when the address ends with five digits.
2. **A ZIP code or a town** typed on the team's page, for a team with no gym of its own (most rec teams). A town is "Town, ST"; a town alone is taken when only one town in the country has that name, otherwise the admin picks from a short list.
3. **No place yet.** Every team starts here. It is left out of every mile figure and named wherever a figure would have used it ("1 school has no place yet: Junipine STEM").

What the admin typed is kept as typed, and the point it was found at (latitude and longitude, from the bundled tables of section 2) is kept beside it **when it is saved**. Reading never looks a place up again, so a later update of the tables never moves a team silently. The screen shows what was found ("✓ Found: Rushfennel, TX") and the team's nearest and farthest teams, which is how an admin catches a wrong ZIP (picture 1).

No street addresses are looked up: that needs a paid service. A ZIP's centre is close enough for "about N miles", and less exact than a home address, which suits a rec team.

A team carried over to a new season keeps its home gym and its place, as it keeps its color.

## 2. The bundled tables (US ZIP codes and towns)

Two public tables of the US Census Bureau's Gazetteer files, read only on the server:

| Table                 | From                                                            | Kept as                                | Size (about)                             |
| --------------------- | --------------------------------------------------------------- | -------------------------------------- | ---------------------------------------- |
| ZIP code centres      | "ZIP Code Tabulation Areas" Gazetteer file, the newest year     | `zip,lat,lon`, 4 decimals (about 11 m) | 33,800 rows, 750 KB plain, 300 KB zipped |
| Town and city centres | "Places" Gazetteer file (incorporated places and census places) | `name,state,lat,lon`, 4 decimals       | 32,000 rows, 1.1 MB plain                |

- **Licence.** Census Bureau data is a work of the United States government and in the public domain (17 U.S.C. §105): free to copy and ship, no licence to agree to. We still name the source, the year and the day fetched in a `README.md` beside the files.
- **Where.** `packages/providers/src/travel/data/` (`us-zip-centres.csv`, `us-town-centres.csv`), fetched and trimmed by `scripts/fetch-place-tables.mjs` from `www2.census.gov`, with a SHA-256 of each file in a test so a changed file is a deliberate change. The sizes above are estimates; step 2.352 writes the real ones in its README.
- **Loading.** Read once per server process, the first time a place is looked up, into a map in memory (a few MB). Never imported by anything the browser loads; the page-size budget (T8 §8) proves it stays out of every page.
- **A ZIP that is not there.** About 41,000 ZIP codes exist but only about 33,800 have an area (post-office-box and single-building ZIPs have none). The screen says "We don't know this ZIP. Try the gym's ZIP, or the town."

## 3. Miles, inside the product

Behind an interface in `packages/providers`, the **travel estimator**: given pairs of places, it answers for each "about how far" and, later, "about how long". The first adapter is **straight-line** (great-circle) miles worked out from the two points, the earth's radius taken as 3,958.8 miles; it answers no minutes. A paid maps adapter can come later without touching any rule (section 10).

**The words.** "about N miles": under 10, the whole number; 10 and over, to the nearest 5 ("about 35 miles"). Every screen with miles says once: "Miles are in a straight line; driving is longer." A warning compares the exact figure, not the rounded one, so "about 30" can sit just under a 30-mile figure.

## 4. A long trip

A league setting, **"A long trip is over"**, in League settings → Season: 30 miles to start (about 40 to 50 minutes' drive in a metro area), any whole number from 5 to 300. It never refuses anything; it decides only where the product warns and what the schedule maker tries to avoid.

## 5. Districts as they are, checked (picture 2)

Season → Divisions (in the league's own word: Districts) says under each division: how many teams, the longest trip and the usual trip (the average over every pair in it), and, when the longest trip is past the long-trip figure, a warning naming the two teams and how many trips are past it. A division with fewer than two placed teams says nothing about miles. The dot picture (section 7) shows the divisions as they are. The button "Suggest districts by distance" opens section 6.

## 6. Suggest districts by distance (pictures 3 and 4)

**What the admin sets:** how many divisions (starting from how many the season has, at least 2), "Keep sizes even" (on to start: sizes differ by one at most; off, each division has at least 2 teams), and the long-trip figure (a link to the setting).

**What it shows:** one line comparing the longest trip today with the longest suggested ("about 75 miles today, about 40 suggested"); the dot picture in the suggested colors; then each suggested division with its longest and usual trip, a warning when past the figure, and its teams, each with where it comes from ("From District 4") and **Move** (to any other suggested division; the trip lines follow at once). "Suggest again" gives another arrangement; the count of teams that move and the sentence "Nothing changes until you press Use these districts" sit above the buttons.

**The suggestion** (pure, in `packages/core`, from points and the estimator's miles):

- It works on one level: the season's top divisions, or the children of one division.
- **What "best" means**, compared in this order: (1) the longest trip in any division, smaller is better, because one 90-minute trip is the complaint; (2) how many trips are past the long-trip figure; (3) the miles of every pair in every division added up (each pair meets in a round robin).
- **How:** from each team in turn as the first seed, pick the other seeds farthest from those chosen, put each team in the group whose farthest member is nearest (the most decided teams first, within the size limit), then swap teams between groups (and, with even sizes off, move one) while that makes it better; keep the best start. The same teams and settings give the same suggestion; "Suggest again" takes the next-best start. Up to 200 teams it answers in well under a second.
- **Fixed teams.** A team with games in the season (played or to play) is not moved, as in the import (S-326): it starts in its own division's group and is shown with "Has games: stays". Teams with no place are not in the suggestion: they stay where they are and are listed under it.
- **Names.** Each suggested group takes the name, color and order of the existing division it shares most teams with; a group left over becomes a new division named by the league's word and the next free number ("District 5"). No division is ever deleted: one left empty is named ("District 5 will be empty") and the admin removes it by hand if they wish.

**Use these districts** is one save, all or none: it creates the new divisions and moves the teams. If anything changed since the suggestion was made (a team moved, a game added), nothing is saved and the screen makes the suggestion again with a line saying why. It is written in the activity log as one entry listing each team moved. After it, every team can still be moved by hand on its page, as today.

On the made-up association (section 9), the suggestion with 4 even districts brings the longest trip from about 75 miles to about 40, moves 13 of 24 schools, and leaves two districts flagged (about 35 and 40 miles: the association's two outlying schools are 35 to 40 miles from most others whatever is done).

## 7. The dot picture

Plain SVG drawn on the server from the points: no map tiles, no background, no outside service. East-west is scaled by the cosine of the middle latitude so distances look right; dots that would overlap are pushed apart a little ("a sketch, not a map"); each dot carries the team's two initials (first letters of its first two words) in white on its division's color (the division's own color when it has one, else a fixed set of four to eight readable colors); a 10-mile bar in a corner. It is staff only, as the miles are. Beside it, the same facts are in the lists, so a screen reader loses nothing; the picture's label says what it shows.

## 8. Travel in the schedule maker (picture 5)

The generator (P7 §4) gains travel beside its present rules. Each is weighed against the others; none can make generating fail.

- **Home games at the home gym.** When the home team's home gym is among the courts ticked, its home games are put there first (another court of the same venue next; anywhere else only when none is free, and listed). This is what makes "who travels" mean anything in an association.
- **A trip** for a team in a game is the miles from the team's place to the game's place: the venue's point, or, for a venue with no ZIP, the home team's place. A team with no place has no trips.
- **Share long trips fairly** (on to start): who is at home in each pairing is chosen so that no team makes all the long trips of its pairings; in a double round robin it is even by itself.
- **No long trips on school nights** (off to start): a league setting in League settings → Season, shown on the generator with a link to it; when on, the admin picks the nights (Monday to Thursday offered first); a game whose trip is past the long-trip figure goes on another night when one is free, and when none is, it is listed ("1 long trip is on a school night: no Friday was free").
- **Offer a gym in between** (on to start, shown only when the league has two venues or more with places): for a game past the long-trip figure, a venue of the league that makes **both** teams' trips shorter than the longer one is offered on the result, game by game: "Play it there" moves that game in the draft; nothing is moved without it.
- **Each team's travel** in the fairness report: home–away, long trips away, and miles for the season (away trips, there and back), with one line saying how many long trips fell where.

## 9. The made-up association

The test data of every step: the 24 invented schools of the demo league (`demo-league-data.ts`), in their four districts as today, at invented points spread like a metro area, about 76 miles from end to end. Each point is miles east and north of an invented centre at 31.1000, −96.7000; latitude = 31.1 + north ÷ 69.0, longitude = −96.7 + east ÷ 59.2, to 4 decimals. Today's District 4 holds the two farthest schools (about 75 miles), which is the case the founder described.

| School               | Today's district | East | North | Latitude | Longitude |
| -------------------- | ---------------- | ---: | ----: | -------: | --------: |
| Nettlewyn Charter    | 1                |    1 |     2 |  31.1290 |  −96.6831 |
| Amberwick Collegiate | 1                |   −2 |     1 |  31.1145 |  −96.7338 |
| Sablewynd Prep       | 1                |   −3 |    14 |  31.3029 |  −96.7507 |
| Kestrelmark STEM     | 1                |    5 |    18 |  31.3609 |  −96.6155 |
| Dunmorrow Academy    | 1                |    2 |     5 |  31.1725 |  −96.6662 |
| Willowquill Prep     | 1                |   −2 |   −30 |  30.6652 |  −96.7338 |
| Glimmerstone Academy | 2                |   −7 |    21 |  31.4043 |  −96.8182 |
| Hazelmoor Collegiate | 2                |    3 |    −1 |  31.0855 |  −96.6493 |
| Pebblewick Charter   | 2                |   −4 |    −1 |  31.0855 |  −96.7676 |
| Junipine STEM        | 2                |    4 |     3 |  31.1435 |  −96.6324 |
| Umberfell Prep       | 2                |  −16 |    −5 |  31.0275 |  −96.9703 |
| Briarquill Academy   | 2                |   16 |     4 |  31.1580 |  −96.4297 |
| Marrowbrook Prep     | 3                |    9 |    24 |  31.4478 |  −96.5480 |
| Cobaltine Academy    | 3                |   −1 |    −3 |  31.0565 |  −96.7169 |
| Yarrowmere Charter   | 3                |   22 |    −4 |  31.0420 |  −96.3284 |
| Fernquill Collegiate | 3                |  −22 |     7 |  31.2014 |  −97.0716 |
| Tamblewick STEM      | 3                |    2 |    30 |  31.5348 |  −96.6662 |
| Ironwhistle Academy  | 3                |   19 |    11 |  31.2594 |  −96.3791 |
| Quarrymoor Charter   | 4                |    6 |   −17 |  30.8536 |  −96.5986 |
| Lindenquay Academy   | 4                |    0 |    −6 |  31.0130 |  −96.7000 |
| Elderfen Prep        | 4                |   −5 |   −21 |  30.7957 |  −96.7845 |
| Vantmesa Collegiate  | 4                |   36 |     8 |  31.2159 |  −96.0919 |
| Oakmistle Charter    | 4                |   10 |   −26 |  30.7232 |  −96.5311 |
| Rushfennel STEM      | 4                |  −40 |    −2 |  31.0710 |  −97.3757 |

What a builder's tests can count on (straight-line miles, rounded as in section 3): today's longest trips are about 50, 35, 45 and 75 miles; 4 even districts suggest about 25, 35, 40 and 30, with 13 schools moving, as in pictures 2 to 4. The made-up town of each school is its first word ("Rushfennel, TX"); the seed writes the points directly and never looks a made-up town up.

## 10. Later, with the founder: driving times

A second estimator adapter asking a maps service for driving minutes between each pair of places (a "distance matrix"), its answers kept per pair of places so each pair is asked about once. A 24-team association is about 276 pairs, asked once a season. Rough prices, from memory and not quotes: Google's and Mapbox's matrix services cost about $2 to $5 per 1,000 pairs past a monthly free allowance, so the first hundred leagues cost roughly $0 to $50 a month. It needs the founder's account and card, and a reading of the service's terms on keeping answers (Google's limit how long answers may be kept, which raises the cost). The screens would then say "about 35 minutes' drive" beside the miles, and the long-trip figure could be set in minutes.

## 11. What this does not do

No street addresses, no map tiles, no live traffic, no travel costs in money, no bus or team-travel booking, no distances on any public page, and no automatic change to divisions or games without the admin pressing a button.
