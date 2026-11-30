# League types and their presets (step 2.270, the design)

For the founder. What a new league is asked, what each answer fills in, how League settings is split into a few sections, and the few set-up screens. Pictures are at the end. Nothing here is built yet: steps 2.267 (settings in sections), 2.269 (the set-up screens), 2.271 (the association demo) and 2.272 (a team's own color) build it.

**The yardstick** (S-231, your words of 2026-11-30): the Al-Hadi stats page. Simple, few words, easy to use. Every screen below was drawn in its look (paper background, white panels, one strong bar of the league's color, plain type) and put beside it (picture 8). Where one of ours is wordier or busier than the Al-Hadi page doing the same job, ours changes.

## 1. The type question

The first set-up screen asks:

> **What kind of league is it?**
> We fill in the usual settings for you. You can change any of them later.

| Answer                     | The line under it                                 |
| -------------------------- | ------------------------------------------------- |
| **Adult recreational**     | Grown-ups playing for fun. Halves, running clock. |
| **School**                 | Schools in districts. High school rules.          |
| **Youth**                  | Kids' teams by age. Shorter quarters.             |
| **I'll set it all myself** | Plain starting values. Nothing chosen for you.    |

Choosing a type only fills in starting values. Every value stays the admin's to change (S-228). Choosing another type later offers that type's values again and changes nothing until the admin says yes (2.269).

## 2. The presets

A preset is **data**: a named bundle of starting values. It will live in one file of presets in `packages/contracts` (`league-type-presets.ts`, beside the season-rule presets already in `season-rules.ts`), keyed by the type (`recreational`, `school`, `youth`, `own`). No league is named in it, and no code checks which type a league is to decide anything: the type only picks which bundle fills the settings (T-814, waiting for the lead's yes).

| Starting value               | Adult recreational                                 | School                                                    | Youth                                              | I'll set it all myself                             |
| ---------------------------- | -------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------- |
| Word for a group of teams    | Conference [R1]                                    | District [S1]                                             | Age group [Y1]                                     | Division (the platform's word)                     |
| Word for a team              | Team                                               | School [S1]                                               | Team                                               | Team                                               |
| Groups                       | Yes, 2 [R1]                                        | Yes, one a district [S1]                                  | Yes, one an age group [Y1]                         | None                                               |
| Game                         | 2 halves of 20 min [R2]                            | 4 quarters of 8 min [S2]                                  | 4 quarters of 6 min [S2]                           | 2 halves of 20 min [M1]                            |
| Overtime                     | 5 min [R2]                                         | 4 min [S3]                                                | 3 min [S3]                                         | 5 min [M1]                                         |
| Clock                        | Running [R2]                                       | Stop clock [S4]                                           | Stop clock [S4]                                    | Running [M1]                                       |
| Running clock when far ahead | Off [R3]                                           | Off [S5]                                                  | On, at a 25-point lead [Y2]                        | Off [M1]                                           |
| Team fouls start again       | Each half [R2]                                     | Each quarter [S6]                                         | Each quarter [S6]                                  | Each half [M1]                                     |
| Bonus                        | From foul 7, double from 10 [R2]                   | From foul 5, two shots; no double [S6]                    | From foul 5, two shots; no double [S6]             | From 7, double from 10 [M1]                        |
| Fouled out at                | 5 [R2]                                             | 5 [S7]                                                    | 5 [S7]                                             | 5 [M1]                                             |
| Timeouts                     | 2 a half, 1 each overtime, none carried [R2]       | 3 long and 2 short a game, 1 each overtime, carried [S8]  | as School [S8]                                     | 2 a half, 1 each overtime [M1]                     |
| How games are recorded       | Live [R4]                                          | Final score; live for a school that keeps statistics [S9] | Final score [Y3]                                   | Live [M1]                                          |
| Statistics kept              | Points, 3s, free throws, fouls, minutes [R4]       | Points, 3s, free throws, fouls, minutes [S9]              | Points and fouls [Y3]                              | Points, 3s, free throws, fouls, minutes [M1]       |
| How names are shown          | Full names [R5]                                    | First name and last initial [S10]                         | First name and last initial [Y4]                   | By who plays, as today [M1]                        |
| Who plays                    | Adults                                             | Under-18s                                                 | Under-18s                                          | Asked, nothing chosen                              |
| Tiebreakers                  | Head-to-head, point difference, points scored [R6] | Head-to-head, point difference, points scored [S11]       | Head-to-head, point difference, points scored [R6] | Head-to-head, point difference, points scored [M1] |

Everything a preset does not name (ranking by win percentage, no ties, forfeit 20–0, no roster limits, the privacy switches) keeps the platform's plain starting value.

**Sources**

- **R1** Faraj's own data structure: `docs/reference/faraj/README.md` (each team carries one of two "conference" values; 12 teams). Numbers only.
- **R2** The tracker's rec-league format, "as Faraj League plays it": `packages/sports/src/basketball/live.ts`, `HALVES` (20-minute halves, 5-minute overtime, bonus 7, double 10, two timeouts a half, one each overtime, none carried). The 5-foul limit is the tracker's and P7's.
- **R3** Neither Faraj's structure (`docs/reference/faraj/faraj-schema.sql`) nor the tracker's `HALVES` has a mercy rule.
- **R4** Faraj's live statistics are points, 3s, 2s, 1s, fouls and minutes (`docs/reference/faraj/layout.txt`, `stat_definitions`), which is the platform's standard set; Faraj scores its games live.
- **R5** Faraj is an adult league; P6 and the privacy setting start an adult league on full names.
- **R6** Faraj's reference holds no tiebreak rule, so the platform's own starting order (P7 §1) is kept.
- **S1** S-230: the school type is the association's shape, schools as teams and districts as divisions.
- **S2** NFHS, _Basketball Scorer–Timer Guidance 2025-26_, "Length of game": "for teams of high school age — four quarters of eight minutes"; "for teams younger than in (a) — four quarters of six minutes". <https://khsaa.org/common_documents/Rules-Basketball-Rules%20and%20NFHS%20Guidance/2025-26/NFHS%202025-26-NFHS%20Basketball%20Scorer-Timer%20Guidance.pdf> The UIL plays these rules: UIL _Basketball Manual 2024-25_, "Playing Rules" ("The current National Federation … Rules shall govern League basketball"). <https://uiltexas.org/files/athletics/manuals/2024-25_Basketball_Manual.pdf>
- **S3** NFHS guidance (as S2), "Overtime play": "the length of each extra period shall be four minutes (or half the time of a regulation quarter for non-varsity contests)". Youth: half of 6 is 3.
- **S4** NFHS guidance (as S2), "Stopping the clock": the timer stops the clock when an official signals a foul or a time-out.
- **S5** The UIL Basketball Manual 2024-25 (as S2) has no running-clock or point-difference rule; it was searched for both.
- **S6** NFHS guidance (as S2): "The bonus penalty is in effect after the fifth team foul in each quarter", two free throws for every common foul other than player-control. NFHS news, 2023-24 rule changes (fouls reset each quarter, Rule 4-8-1): <https://nfhs.org/articles/free-throw-procedures-and-foul-administration-amended-in-2023-24-high-school-basketball-rules-changes/>
- **S7** NFHS guidance (as S2): the scorer signals when "any player is charged with his or her fifth foul".
- **S8** NFHS guidance (as S2) names 60-second and 30-second charged time-outs. The counts (three 60-second, two 30-second, one more each overtime, unused carried, NFHS 5-11-1) are the tracker's own `NFHS_QUARTERS` in `packages/sports/src/basketball/live.ts`; the rule-book number there was not re-read here, since the NFHS book is not free to read.
- **S9** S-230: a school keeping statistics with the tracker gets the rich pages; one that does not still has its schedule, results and table. The tracker's game page keeps minutes, points, 3s and 2s (picture 8).
- **S10** S-230: under-18s by first name and last initial.
- **S11** UIL Basketball Manual 2024-25 (as S2), "Pool play": "the team that defeated the other in head-to-head competition will be the winner". A district tie is otherwise settled by a play-off game the district committee orders ("District Certification"), which a league adds by hand as a game.
- **Y1** No published rule: youth leagues group teams by age, so "Age group" is the common word. Changeable.
- **Y2** Tennessee's middle-school association (TMSAA), "Basketball Regulations": a continuous clock once "one team gets a 25-point advantage over its opponent in the fourth quarter" (<https://ms.tssaa.org/basketball-regulations>). Ours starts it at a 25-point lead in any quarter, because the setting has no "fourth quarter only"; the admin can raise it or turn it off.
- **Y3** Reason, not a rule: youth games are kept by volunteers, so a youth league starts with final scores and points and fouls only. A team or a game can still be scored live.
- **Y4** The platform's youth start (P6, R-29): children by first name and last initial.
- **M1** "I'll set it all myself" leaves the platform's plain starting values (`defaultSeasonRules` in `packages/contracts/src/season-rules.ts`, P7 §1), as 2.269's done test says.

## 3. The association demo is a league of the school type (S-230)

The demo (2.271) is made like any school league: the School preset gives it districts as its groups, schools as its teams, 8-minute quarters with a stop clock and the bonus on the fifth foul, final scores by default, and players by first name and last initial.

- **A school that keeps statistics with the tracker** (in the demo, the one school whose kept season is brought in) has its games recorded live. Its pages carry a roster with season numbers, leaders, box scores and play-by-play, like the Al-Hadi page today.
- **A school that does not** keeps the same team page with its schedule, results and place in the table. Where the numbers would be, one quiet line says "This school keeps scores only." No empty tables.
- **How a school turns it on** (decided for you, below): Admin → Teams → the school → "Keeps statistics" (on or off). On makes that school's games not yet played offer live scoring and the fill-in box score; nothing already played changes. An association admin does it; a school's own staff can ask.

## 4. League settings in six sections

Today League settings and Season settings are two long pages (League settings is about 8,700 pixels tall on a laptop). After 2.267 there is one League settings page with six sections, like a phone's Settings: a list of six rows, each opening its own short page (pictures 3 and 4). Each row shows its main value without being opened. Season-wide values sit under the season they belong to, with the season named at the top of the section.

Every setting on the two pages today, by its words on the page (from `packages/site/src/messages/en/admin-settings.ts`), placed once, with its new line:

| Section                     | Setting today                                                         | New line (few words)                    |
| --------------------------- | --------------------------------------------------------------------- | --------------------------------------- |
| **League**                  | The league's name                                                     | What everyone sees                      |
| League                      | Short name (in the address)                                           | Your league's web address               |
| League                      | Contact email                                                         | Where visitors write to you             |
| League                      | City                                                                  | Shown in the league finder              |
| League                      | Time zone                                                             | Game times follow it                    |
| League                      | List the league in the league finder                                  | Let people find you                     |
| League                      | Who plays                                                             | Adults, under-18s or both               |
| League                      | (new) Kind of league                                                  | Its preset; choose again to re-apply    |
| League                      | Words: in place of "division(s)", "club(s)", "round(s)", "captain(s)" | Your league's own words                 |
| League                      | (new word) in place of "team(s)"                                      | Your league's own words                 |
| League                      | Admins                                                                | Who helps run the league                |
| League                      | Export                                                                | Download everything                     |
| League                      | Hand over this league                                                 | Make someone else the owner             |
| League                      | Delete this league                                                    | Only the owner                          |
| **Season**                  | Season name                                                           | Like "Spring 2027"                      |
| Season                      | First day; Last day                                                   | When it runs                            |
| Season                      | Make this the current season                                          | Pages open on it                        |
| Season                      | Show it / Hide it again (who can see the season)                      | Visible to visitors or not              |
| Season                      | Archive this season                                                   | Locks it for good                       |
| Season                      | Start a season (name, short name, dates, carry over teams)            | A fresh season                          |
| Season                      | Divisions                                                             | Your groups and their teams             |
| Season                      | Smallest roster; Largest roster                                       | Players a team may have                 |
| Season                      | Rosters lock on                                                       | After it, only admins change rosters    |
| Season                      | Each player on a team wears a different number                        | No two alike on a team                  |
| **Game rules**              | Start from a preset (Use High school / Rec league)                    | Becomes the kind of league's preset     |
| Game rules                  | Game format                                                           | Halves or quarters                      |
| Game rules                  | Minutes in each half or quarter                                       | How long each one is                    |
| Game rules                  | Minutes of each overtime                                              | Length of each extra period             |
| Game rules                  | Clock                                                                 | Stop clock or running clock             |
| Game rules                  | Stop clock in the last minutes; Those last minutes are of             | Last minutes always stop                |
| Game rules                  | With a stop clock: running clock once a team leads by                 | Lead that starts a running clock        |
| Game rules                  | Team fouls start again                                                | When the count resets                   |
| Game rules                  | Bonus from team foul number                                           | Free throws for the other side          |
| Game rules                  | Double bonus from team foul number                                    | Two shots from this foul                |
| Game rules                  | Personal fouls that put a player out                                  | Fouls that end a player's game          |
| Game rules                  | Full timeouts; Short timeouts; Timeouts are given                     | How many, and per what                  |
| Game rules                  | Timeouts in each overtime; unused timeouts carry over                 | Extra ones each overtime                |
| **Scoring and stats**       | How games are recorded                                                | Final score, box score or live          |
| Scoring and stats           | Statistics kept                                                       | Which numbers are kept                  |
| Scoring and stats           | Games needed to be ranked                                             | 0 means ranked from the first game      |
| Scoring and stats           | Which games a scorekeeper may score                                   | Any game, or only their own             |
| Scoring and stats           | How long a scorekeeper may reopen a game                              | Minutes to fix an early "End game"      |
| Scoring and stats           | Whether scorekeepers may change a game's format                       | Or they ask an admin                    |
| Scoring and stats           | Whether teams may choose who sees their statistics                    | Teams decide, or you do                 |
| Scoring and stats           | Who sees a new team's statistics                                      | Until the team chooses                  |
| **Standings**               | Rank teams by                                                         | Win percentage or points                |
| Standings                   | Points for a win; for a tie; for a loss                               | When ranking by points                  |
| Standings                   | Columns the public table shows                                        | What visitors see                       |
| Standings                   | When teams are level (first to fourth tiebreaker)                     | In this order                           |
| Standings                   | Ties                                                                  | Allowed or not                          |
| Standings                   | Score of the team that did not forfeit; that forfeited                | The score a forfeit counts as           |
| Standings                   | Count forfeit scores in point difference                              | Yes or no                               |
| **Privacy and public site** | Names on public pages                                                 | Full, first name and initial, or hidden |
| Privacy and public site     | Children's full names                                                 | Only with parents' agreement            |
| Privacy and public site     | Whether adults may ask for initials                                   | Children always may                     |
| Privacy and public site     | Whether scorekeepers see full names                                   | On the scoring screens                  |
| Privacy and public site     | Player pages                                                          | A page for each player                  |
| Privacy and public site     | Asking search engines not to show the league                          | Never shown if children play            |
| Privacy and public site     | The notice on public pages                                            | A line on every page                    |
| Privacy and public site     | Where members land first                                              | League home or their team               |
| Privacy and public site     | Publishing (Publish, Archive, Un-archive)                             | Live, draft or archived                 |

The long explanations stay, behind each setting's own page: a setting's row has only its name, its value and the short line. The privacy confirmations and "what this changes" notes keep their wording where they protect children (they are legal or safety text, not chatter). 2.267's test checks this list against the message files.

## 5. The set-up screens (2.269)

Shown the first time an owner opens a league that has not been set up. A thin progress line, one question a screen, a main button and **Skip** on every screen. Nothing is lost by skipping: every answer is in League settings later.

| Screen | Question                       | Choices                                                                                              |
| ------ | ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| 1      | What kind of league is it?     | The four types (section 1). Next, or Skip (Skip = "I'll set it all myself").                         |
| 2      | (the preset's name) rules      | The preset in plain lines (picture 2). "Looks right", tap a line to change it, or Skip.              |
| 3      | How many districts? (its word) | A number with − and +, then about how many teams (kept for "Generate schedule"). Next, or Skip.      |
| 4      | Game rules                     | The game, the clock, the bonus and the statistics, as the preset set them. Keep these, Change, Skip. |
| 5      | Your league's name and place   | Name, city, time zone (filled from the browser), who plays (as the preset set it). Done, or Skip.    |

The name comes last because a league made at a terminal already has one; when it has none, screen 5 comes first.

## 6. Pictures

All are mock screens (HTML in `docs/design/mocks/`, drawn with `node docs/design/mocks/render.mjs`), with the made-up league "Larkvale" and made-up teams.

1. The type question: `docs/design/mocks/pictures/type-question-390.png`
2. One preset summary (School): `docs/design/mocks/pictures/preset-summary-390.png`
3. League settings in sections, phone: `docs/design/mocks/pictures/settings-sections-phone-390.png`
4. League settings in sections, laptop: `docs/design/mocks/pictures/settings-sections-1280.png`
5. Set-up, how many districts: `docs/design/mocks/pictures/setup-divisions-390.png`
6. Set-up, game rules: `docs/design/mocks/pictures/setup-rules-390.png`
7. A team page in its own color (2.272): `docs/design/mocks/pictures/team-color-390.png`
8. The Al-Hadi page beside ours: made on this computer from the tracker run with a throwaway database and made-up names, and kept OUT of the repository (pictures of a real school's pages are never committed, START-HERE section 3); `comparison.html` shows them when they are made again into `pictures/` by `render.mjs`. No live site was opened.

## 7. Decided for you, waiting for your yes

These are product choices this design made where nothing was settled; each leaves the admin the most room and is easy to change. They need decision numbers from the lead.

- The four answers' names and lines (section 1), and "Skip" on screen 1 meaning "I'll set it all myself".
- The six sections and their names (section 4); Admins, Export, Hand over and Delete sit under League.
- A new word, "team", joins the league's own words, so a school league can say "school".
- A youth league starts on final scores with points and fouls only, and a running clock at a 25-point lead.
- A school is switched to "keeps statistics" by an admin on its team page, which turns live scoring on for its games not yet played.

The technical ones are waiting files: T-814 (where presets live) and T-815 (how the mock pictures are made).
