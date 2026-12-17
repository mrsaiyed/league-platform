# Walk: you are an association's owner

<!-- Editing this page: a text in straight quotes, "like this", is the exact words of a screen
and a test (tests/first-test-words.test.mjs) checks it against the English message files; a
"…" inside it stands for a part that changes (a name, a number). Anything else that needs
quotation marks (what you type, a made-up name, a line the black window prints) goes in
curly quotes, “like this”, which the test leaves alone. -->

In this walk you are the owner of a made-up schools association: six school leagues, one sport each, with the same 28 made-up schools in 4 districts, and 3 rounds already played. You move between the leagues, start a seventh league as soccer and set it up, enter a drawn game and see the standings, open the basketball league's Girls teams, and bring people in from a file. Everything is made up and lives only on your own computer while the site runs. It takes about 40 minutes.

## Start the practice site for it

You need the project on your computer once, on the branch `build/stage-1` (see [the first test](first-test.md), “By hand”: `git clone`, `git checkout build/stage-1`, `npm ci`). Then open **PowerShell** in the project's folder and type these lines, one at a time:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
$env:LOCAL_DATA = "made-up-database"
$env:LOCAL_SIMULATED_ASSOCIATION = "on"
$env:LOCAL_DEMO_LEAGUE = "on"
$env:START_A_LEAGUE = "on"
$env:PUBLIC_BASE_URL = "http://127.0.0.1:3000"
npm run dev:web
```

The start plays the whole association first. The window says so in a line that starts with `Playing a simulated association at start: 6 school leagues of 28 schools in 4 districts` and says about how long it will take (about a minute or two), and later how long it took. Wait for it before you open the site.

Stop the site with Ctrl+C. Nothing is kept: the next start plays the association again from the beginning. When you are done, close the window, so the lines above go with it.

Every player here is a made-up child, so their names show as the league's name rule says (a first name and a last initial, or less): no full name anywhere. In the import (step 8) type only made-up names.

## The walk

1. **Sign in as the association's owner.** Open `http://127.0.0.1:3000/signin/made-up-people`. The page says "Be a made-up person". Press "Be …" for “Association Owner”. It reads the code for you; choose any password of 8 or more characters. A screen "Your name" asks once for your first and last name (type any made-up ones and tap "Save my name"). You land on "Your account".
2. **Your six leagues.** Under "Your leagues", "Leagues you own" lists six leagues, “Made-up Schools Basketball”, “Made-up Schools Soccer”, “Made-up Schools Volleyball”, “Made-up Schools Baseball”, “Made-up Schools Softball” and “Made-up Schools Football”, each with its sport and its state (such as "Draft, not published yet" or "Published"), and "Admin" beside it. Tap "Admin" beside “Made-up Schools Basketball”.
3. **Move between leagues.** In the admin's menu is "All your leagues" (on a phone, behind the menu button at the top right; on a laptop, down the side). It takes you to your account page, where you tap "Admin" beside the league you want: tap it beside “Made-up Schools Soccer” and you are in the soccer league's admin. Open "Teams" (in the same menu), then go back through "All your leagues" to the volleyball league. On a laptop the side also has a "Your leagues" fold: your six leagues, the one you are in marked "Open now", and tapping another one lands you on the same area, "Teams", there.
4. **Start a league as soccer.** On "Your account", under "Start a league", type `Lakeside Soccer` in "League name". Leave "Short name (its address)" empty (it is made from the name), choose a "Time zone" (the form needs one), and tap "Start the league". You land on its set-up. On the first screen, "What kind of league is it?", choose "Youth league" and, under "Sport", "Soccer" (it says "Only basketball has live scoring. Other sports keep final scores, with draws and points as the sport usually has them. You can change any of it later."). Tap "Next".
5. **Set it up.** Answer each question and tap "Next" ("Skip this question" leaves one): "Name and place", "Who plays?" (choose "Under-18s"), and how many groups of teams. At "Starting settings" read what it will use and tap "Looks right". The new league is now in "Your leagues" too, with soccer as its sport. It has no teams yet: for a drawn game, the next step uses the association's soccer league, which has its schools and games.
6. **Enter a draw, and see the standings.** In “Made-up Schools Soccer”'s admin tap "Schedule". Inside a round tap "Add a game": choose two schools, change "Date" to **yesterday**, type any time, and tap "Add game" (it is under the round's "Add a game") (if the page then offers "Publish this schedule", tap it). Tap "Games". On the new game, which says "AWAITING RESULT", tap "Enter the final score", type 1 for each school and tap "Save final score". A draw asks "Make this final?": tap "Yes, make it final". It says "Saved: … is final." Soccer has no live scoring here, so "Games" does not offer "Live" or a "Box score" for it, only the final score. (The made-up soccer league already has some drawn games, so its table shows draws before you add yours.) Open the league's public "Standings" (its page says “The standings.”): both schools have the draw, and the table is ranked by points (3 for a win, 1 for a draw). The public menu has no "Stats" for a soccer season, and its home shows no leaders.
7. **The basketball league's Girls teams.** Use "Your leagues" to open “Made-up Schools Basketball”, and tap "Teams". It has two programs, Boys and Girls, each its own season. In the season box at the top choose “Girls 2025–26”. The page says "Teams of …" with the girls' season, and, because you run both programs, "Program: …" names Girls. Add a team there and it goes into the girls' season; a team's own page works on its own season.
8. **Bring people in from a file.** In the same league tap "Schedule", then "Import games from a spreadsheet", and go down to "Import people and teams". Tap "Download the people and teams template (CSV)" and open it in Excel. Fill a few rows with made-up people: first name, last name, birth date, team, number, and "Player" or "Coach" as the role. Save it as CSV. Choose it under "People and teams file (CSV)" and tap "Upload people and teams". The preview says how many people it names, the places on team rosters, "Teams to create: …", any bad row by its number, and "Possible duplicates" where a name is already in the league (choose, for each, the person already there or "Add as a new person"). A birth date that makes someone very young or very old asks you to tick "Keep these birth dates". Tap "Add the people and teams": it says "The people and teams were added." "Undo this import" takes it all back, as long as nothing it added has changed since.

   **Schools into districts from one file (step 2.321).** Use "Your leagues" to open the soccer league you started in step 4 (Lakeside Soccer), tap "Schedule", then "Import games from a spreadsheet", and go down to "Import people and teams". Make a file with two columns, `Team` and `District`, and one row per school: a few made-up schools, each with one of two or three made-up district names (no people are needed). Choose it under "People and teams file (CSV)" and tap "Upload people and teams". The preview has a "Divisions" part (in your league's own word): "Divisions to create: …" names the districts the season has not got, and a line per school says which one it goes into. A school already in another district moves only while it has no games; one with games is named with the reason and stays. Tap "Add the people and teams": the districts are made and each school is in its own (see "Teams"). The same file again makes nothing. "Undo this import" removes the schools and sends the districts it made to the bin.

9. **Its look and pages as an association (step 2.311).** Start another league (as in step 4), and on the first screen, "What kind of league is it?", choose "School league". Beside the choices a picture of the "Association" design shows, with the line "Starts in the Association design." and the pages it starts with: the schedule and the standings by district first. Finish the set-up. The league's site starts in the association's design, and its draft already holds the association's pages: Home with the games to come, the standings by district (short tables), the schools grid, the latest results, the bracket and the sponsors. Nothing is public yet: in Admin → Edit site, check the pages and press "Publish". To change the look, press "Design" in Edit site, pick another starting design or change the colors, press "Save the design", then "Publish" (the design and the pages go together). Choosing another kind during the set-up replaces the pages the kind put there and keeps any you changed.

10. **Open a league's public site (step 2.319).** The practice start publishes each of the six leagues' look and pages for you, so nothing is pressed. Open `http://127.0.0.1:3000/association-basketball` (the other five are `association-soccer`, `association-volleyball`, `association-baseball`, `association-softball` and `association-football`), on a phone or in a narrow window. It is already the association's look, not a rec league's: a pale slate page with white cards, a navy banner and one burnt-orange accent. From the top: the banner with the league's name and its buttons "See the schedule" and "View the standings"; the games to come, under "On the schedule"; "The standings", one short table for each of the four districts (the whole tables with their notes are on "Standings"); "Schools", every school as a small card with its round initials badge, grouped under its district (each card opens that school's team page) and "See the teams" beside the title; then the latest games and "Recent results" as cards, and the sponsors if the league has any. A league you start yourself in step 9 is not like this until you press "Publish": only the practice leagues are published for you.

11. **Places and travel (steps 2.354 to 2.362).** Every one of the 28 schools in every league of this practice start has an invented town (the first word of its name and “TX”), a gym with an invented point and ZIP code, and its gym as its home; nothing was looked up. In the basketball league's admin, start on Admin home and go by taps: "Teams" in the menu, then "Where schools are": every school has a place, and "Next: check your districts" leads to the Districts page (the same page is reached from "Teams" by "Districts: check the trips, or suggest by distance", and from "Season settings" by its “Districts” button). Read each district's longest trip; tap “Suggest districts by distance”, ask for 4 districts of even size and read the comparison with today's districts. In this league every school already has games, so each one says “Has games: stays”: the whole walk, with the schools moving, is on the Larkvale league (below, “Divisions by place”).

## Divisions by place (the Larkvale league, step 2.362)

The made-up Larkvale league comes with the practice start above (its `LOCAL_DEMO_LEAGUE` line) and has 24 schools at invented places. Open `http://127.0.0.1:3000/signin/made-up-people` and press "Be …" for “Lark Owner”, open its Admin home, and from there only tap:

1. **The season.** Choose 2026–27 at the top (the draft next season: the same schools, no games yet).
2. **Where schools are.** Tap "Teams" in the menu, then "Where schools are". Under "Paste a list", paste one school a line, its name then a ZIP code or “Town, ST”, and tap "Save the list": "Saved 24 places." and "24 of 24 schools have a place".
3. **One school's place.** In a school's own card, type a ZIP code in "ZIP code or town" and tap "Save the place": it says “Saved:” and the place.
4. **Districts.** Tap "Next: check your districts". District 4 is warned: about 75 miles between Vantmesa Collegiate and Rushfennel STEM, roughly 2 hours by car. (A school's pasted ZIP code does not move it: each school plays at its own gym, and the gym's place counts first.)
5. **Suggest.** Tap "Suggest districts by distance", ask for 4 and keep sizes even: "Longest trip: about 75 miles today, about 40 suggested."
6. **Use.** Tap "Use these districts": the schools move, and nothing was saved before this tap.
7. **Generate with travel.** Back on Admin home, tap "Schedule", open "Generate a schedule", keep "Share long trips fairly" on, choose Tuesdays and Fridays, and tap "Generate": each school's miles and a rough time, and "All 3 long trips are on Fridays." for the district of Rushfennel STEM.
8. **Play it there.** Under "A gym in between?", Umberfell Prep Gym is offered for Pebblewick Charter and Rushfennel STEM: “Pebblewick Charter's drive goes from about 35 to about 15 miles” (or Rushfennel STEM's, to about 25, when it is the one visiting) (a gym is offered when it cuts the long trip by 10 miles or more, S-445). Tap "Play it there" and that one game moves there.
9. **Nothing public.** Signed out, no page of the league shows a town, ZIP code, point or mile figure.

If a step is not as written here, tell the lead which step and what you saw.

## What is not in yet

- **Adding a program by hand** (stage 6): the basketball league's two programs were made by the practice start, not on a screen.
- **Media**, **the draft**, **result disputes**, and **the public “go live” button**: none is built yet.
