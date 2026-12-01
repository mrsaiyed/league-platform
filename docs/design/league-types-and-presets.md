# League types and their presets (step 2.270, the design)

> **For the founder**
>
> 1. Look at the six pictures in "What it looks like", then read the ten lines under them.
> 2. On your computer, `comparison-1280.png` puts the Al-Hadi page beside ours. It is not in the repository, because it shows a real school's pages.
> 3. One question, no need to wait: **Faraj: running clock, 2 timeouts a half, bonus at 7 and double bonus at 10. Is that right?**
> 4. Everything below "The rest is for the builders" is for the builders.

Nothing here is built yet. Steps 2.267 (settings in sections), 2.269 (set-up screens), 2.271 (the association demo) and 2.272 (a team's own color) build it.

**The yardstick** (S-231, your words of 2026-11-30) is the Al-Hadi stats page: simple, few words, easy to use. Every screen here is drawn in its look (paper background, white panels, one strong bar of the league's color, plain type) and was put beside it. Where one of ours is wordier or busier than the Al-Hadi page doing the same job, ours changes.

## What it looks like

All six are mock screens of the made-up league "Larkvale", in `docs/design/mocks/pictures/`:

1. The type question: `type-question-390.png`
2. A school league's starting settings: `preset-summary-390.png`
3. League settings in six sections, on a phone: `settings-sections-phone-390.png`
4. The same on a laptop, with Game rules open: `settings-sections-1280.png`
5. Set-up, how many districts: `setup-divisions-390.png`
6. A team page in its own color (2.272): `team-color-390.png`

**The ten lines:**

1. Making a league asks one question first: what kind of league is it? The answers are Adult league, School league, Youth league, or I'll set it all myself.
2. The answer fills in the usual settings. You can change every one of them later.
3. Set-up is five short screens (step 2.269, S-227): the kind of league, name and place, who plays, how many groups, then its starting settings. Every screen can be skipped. The mock drew four; who plays got a screen of its own because moving to adults needs its own confirmation (full names shown), and the groups come before the starting settings so the settings show the groups' word.
4. If nobody says who plays, the league is treated as a children's league until an admin answers. That is the safe side.
5. A kind of league sets who plays: in the set-up it preselects the answer on the who-plays screen, unless the admin answered that screen earlier in the same set-up (S-255). How names are shown then follows who plays, as it does today.
6. Choosing another kind later never changes who plays or names in one tap. Those still go through their own save, with its questions.
7. League settings becomes one page of six sections: League, Season, Game rules, Scoring and stats, Standings, Privacy and public site.
8. Each section shows its main value without being opened, and each setting has a few words, not a paragraph.
9. A school league is the shape of the association demo. A school that keeps statistics gets the rich pages, and one that does not still has its schedule, results and table.
10. A team's page wears the team's color, taken from its logo and confirmed by the admin.

---

**The rest is for the builders.**

## 1. The type question

> **What kind of league is it?**
> We fill in the usual settings for you. You can change any of them later.

| Answer                     | The line under it                                |
| -------------------------- | ------------------------------------------------ |
| **Adult league**           | Rec and city leagues. Two halves, running clock. |
| **School league**          | Schools in districts. High school rules.         |
| **Youth league**           | Kids' teams by age group. Shorter quarters.      |
| **I'll set it all myself** | The basic settings. Change what you like.        |

The answers are by age only: a children's rec league and a serious adult league both find their answer. "Skip" on this screen means "I'll set it all myself".

**Who plays, unanswered.** "I'll set it all myself" sets nothing about who plays, and any screen can be skipped. Until who plays is answered, the league is treated as under-18s: first name and last initial, out of search engines, no player pages. This is the same direction as S-136 ("a child until an admin says otherwise"). `league:make` always gives an answer today, so anything else would protect children less than now.

## 2. The presets

A preset is **data**: a named bundle of starting values, in one file of presets in `packages/contracts` (`league-type-presets.ts`, beside the season-rule presets in `season-rules.ts`), keyed `recreational`, `school`, `youth`, `own` (T-814). No league is named in it, and no code branches on a league's type.

**A preset sets who plays, never names.** It leaves names on "by who plays", so a walk-up or a recorded child in an adult league is still shown as a child (S-136). **Choosing a type again** re-applies its game, season and word values, after a question. It never changes who plays or names in that tap. Those two go through today's "Save who plays", with its confirmations (which clear the parents' confirmation), or are left as they are.

| Starting value               | Adult league                                       | School league                                                | Youth league                                       | I'll set it all myself                             |
| ---------------------------- | -------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------- | -------------------------------------------------- |
| Word for a group of teams    | Conference [R1]                                    | District [S1]                                                | Age group [Y1]                                     | Division                                           |
| Word for a team              | Team                                               | School [S1]                                                  | Team                                               | Team                                               |
| Groups                       | Yes, 2 [R1]                                        | Yes, one a district [S1]                                     | Yes, one an age group [Y1]                         | None                                               |
| Game                         | 2 halves of 20 min [R2]                            | 4 quarters of 8 min [S2]                                     | 4 quarters of 6 min [S2]                           | 2 halves of 20 min [M1]                            |
| Overtime                     | 5 min [R2]                                         | 4 min [S3]                                                   | 3 min [S3]                                         | 5 min [M1]                                         |
| Clock                        | Running, **not checked** [R3]                      | Stop clock [S4]                                              | Stop clock [S4]                                    | Running [M1]                                       |
| Running clock when far ahead | Off [R3]                                           | Off [S5]                                                     | Off [Y2]                                           | Off [M1]                                           |
| Team fouls start again       | Each half [R2]                                     | Each quarter [S6]                                            | Each quarter [S6]                                  | Each half [M1]                                     |
| Bonus                        | From foul 7, double from 10 [R2]                   | From foul 5, two shots; no double [S6]                       | From foul 5, two shots; no double [S6]             | From 7, double from 10 [M1]                        |
| Fouled out at                | 5 [R2]                                             | 5 [S7]                                                       | 5 [S7]                                             | 5 [M1]                                             |
| Timeouts                     | 2 a half, 1 each overtime, **not checked** [R3]    | 3 long and 2 short a game, 1 each overtime, not carried [S8] | as School [S8]                                     | 2 a half, 1 each overtime [M1]                     |
| How games are recorded       | Live [R4]                                          | Final score [S9]                                             | Final score [Y3]                                   | Live [M1]                                          |
| Statistics kept              | Points, 3s, free throws, fouls, minutes [R4]       | Points, 3s, free throws, fouls, minutes [S9]                 | Points and fouls [Y3]                              | Points, 3s, free throws, fouls, minutes [M1]       |
| Who plays                    | Adults                                             | Under-18s                                                    | Under-18s                                          | Not set: treated as under-18s (section 1)          |
| How names are shown          | By who plays                                       | By who plays (first name and last initial) [S10]             | By who plays (first name and last initial)         | By who plays                                       |
| Tiebreakers                  | Head-to-head, point difference, points scored [R5] | Head-to-head, point difference, points scored [S11]          | Head-to-head, point difference, points scored [R5] | Head-to-head, point difference, points scored [M1] |

Everything a preset does not name keeps the platform's plain starting value. That covers ranking by win percentage, no ties, a forfeit counted as 20–0, no roster limits, and the privacy switches.

**One school preset.** The School league's game values are the existing "High school" season preset (`seasonRulesPreset('high-school')`), and so are its timeouts: 3 long and 2 short a game, 1 each overtime, not carried. That also matches TCSAAL. NFHS as written carries unused timeouts into overtime (the tracker's `NFHS_QUARTERS`). A league that plays it that way, such as a UIL district, turns "carry over" on as data. There is no second school preset.

**Sources**

- **R1** Faraj's own data structure, `docs/reference/faraj/README.md`: each team carries one of two "conference" values. Numbers only.
- **R2** The tracker's rec-league format, "as Faraj League plays it" (`packages/sports/src/basketball/live.ts`, `HALVES`): 20-minute halves, 5-minute overtime, bonus 7, double 10. The 5-foul limit is P7's.
- **R3 Not proven.** `HALVES` holds no clock mode, and its own comment says of the timeouts "common in rec leagues; confirm with the league". `docs/reference/faraj` gives no clock, timeouts, bonus or mercy rule. So "Running" is P7's default and the timeouts are the tracker's guess, neither checked with Faraj. This is the founder's one question at the top.
- **R4** Faraj's live statistics are points, 3s, 2s, 1s, fouls and minutes (`docs/reference/faraj/layout.txt`, `stat_definitions`), which is the platform's standard set.
- **R5** Faraj's reference holds no tiebreak rule, so the platform's starting order is kept (P7 §1).
- **S1** S-230: schools as teams, districts as divisions.
- **S2** NFHS, _Basketball Scorer–Timer Guidance 2025-26_, "Length of game": "for teams of high school age — four quarters of eight minutes"; "for teams younger than in (a) — four quarters of six minutes" (<https://khsaa.org/common_documents/Rules-Basketball-Rules%20and%20NFHS%20Guidance/2025-26/NFHS%202025-26-NFHS%20Basketball%20Scorer-Timer%20Guidance.pdf>). The UIL plays these rules: UIL _Basketball Manual 2024-25_, "Playing Rules" (<https://uiltexas.org/files/athletics/manuals/2024-25_Basketball_Manual.pdf>).
- **S3** NFHS guidance (as S2), "Overtime play": "four minutes (or half the time of a regulation quarter for non-varsity contests)". For youth, half of 6 is 3.
- **S4** NFHS guidance (as S2), "Stopping the clock": the clock stops when an official signals a foul or a time-out.
- **S5** The UIL manual (as S2) has no running-clock or point-difference rule. It was searched for both.
- **S6** NFHS guidance (as S2): "The bonus penalty is in effect after the fifth team foul in each quarter", with two free throws. NFHS news on the 2023-24 changes (Rule 4-8-1): <https://nfhs.org/articles/free-throw-procedures-and-foul-administration-amended-in-2023-24-high-school-basketball-rules-changes/>
- **S7** NFHS guidance (as S2): the scorer signals "any player … charged with his or her fifth foul".
- **S8** The existing "High school" season preset and TCSAAL's timeouts (`TCSAAL_TIMEOUTS`). NFHS guidance names 60- and 30-second time-outs. Carrying them over is the NFHS rule as written (see "One school preset").
- **S9** S-230: most schools send final scores. A school that keeps statistics records its games live (section 3).
- **S10** S-230: under-18s by first name and last initial. This is what "by who plays" gives an under-18s league.
- **S11** UIL manual (as S2), "Pool play": "the team that defeated the other in head-to-head competition will be the winner". Otherwise a district tie is settled by a play-off game the district committee orders, which a league adds by hand.
- **Y1** No published rule. Youth leagues group teams by age.
- **Y2** Off. A mercy rule is the admin's to choose. The one published youth rule found (Tennessee's middle schools, a 25-point continuous clock in the fourth quarter only, <https://ms.tssaa.org/basketball-regulations>) cannot be written in today's setting, which has no "fourth quarter only".
- **Y3** Reason, not a rule: volunteers keep youth games, so they start with final scores and points and fouls only.
- **M1** The platform's plain starting values (`defaultSeasonRules`, P7 §1), as 2.269's done test says.

## 3. The association demo is a league of the school type (S-230)

The School preset gives the demo (2.271) districts, schools as teams, 8-minute quarters with a stop clock, the bonus on the fifth foul, final scores, and under-18s. Where the demo's association plays differently, its league changes those values as data, never as code.

**"Keeps statistics" (a school's switch).** It is set in Admin → Teams → the school, by an admin.

- **On:** for that school's games not yet played, live scoring and the fill-in box score are offered first. Its pages gain the roster with season numbers, leaders, box scores and play-by-play, like the Al-Hadi page.
- **Who sees those numbers** follows the league's existing "Who sees a new team's statistics" setting (and the team's own choice where the league allows it). The switch never changes names.
- **Off:** final score is offered first. Live scoring is still there for any game. The switch only changes what is offered first and never forbids a way of scoring. A school with no numbers keeps its schedule, results and place in the table, and where the numbers would be, one quiet line says "This school keeps scores only."

The same holds in every type: "How games are recorded" picks what is offered first, and every game can still be scored any way.

## 4. League settings in six sections

Today League settings and Season settings are two long pages (League settings is about 8,700 pixels tall on a laptop). After 2.267 there is one page with a list of six sections, each opening its own short page (pictures 3 and 4). There are no colored tiles, just one color, as on the Al-Hadi page. Each row shows its main value. A setting has a second line only where its name and value do not already say it.

| Section                 | Hint on the list            | Value shown        |
| ----------------------- | --------------------------- | ------------------ |
| League                  | Name, words, admins, export | The kind of league |
| Season                  | Dates, groups, rosters      | The season's name  |
| Game rules              | Clock, fouls, timeouts      | "4 × 8 min"        |
| Scoring and stats       | Who scores, what's kept     | "Live"             |
| Standings               | Ranking, tiebreakers        | "Win %"            |
| Privacy and public site | Names, pages, publishing    | "Published"        |

There is one preset control: "Kind of league" under League. Today's "Start from a preset" under the season's game rules becomes this one control. Choosing a kind again asks first, re-applies the game, season and word values, and leaves who plays and names alone (section 2).

Every setting on the two pages today, by its words on the page (from `packages/site/src/messages/en/admin-settings.ts`), is placed once. A second line is given only where it adds something:

| Section                 | Setting today                                                                              | Second line (only where needed)         |
| ----------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------- |
| League                  | The league's name                                                                          |                                         |
| League                  | Short name (in the address)                                                                | Your league's web address               |
| League                  | Contact email                                                                              | Where visitors write to you             |
| League                  | City                                                                                       |                                         |
| League                  | Time zone                                                                                  | Game times follow it                    |
| League                  | List the league in the league finder                                                       |                                         |
| League                  | Who plays                                                                                  | Until answered: under-18s               |
| League                  | (new) Kind of league, which takes in "Start from a preset" (Use High school / Rec league)  | Starting settings; asks before changing |
| League                  | Words: in place of "division(s)", "club(s)", "round(s)", "captain(s)", and (new) "team(s)" | Your league's own words                 |
| League                  | Admins                                                                                     |                                         |
| League                  | Export                                                                                     |                                         |
| League                  | Hand over this league                                                                      | Make someone else the owner             |
| League                  | Delete this league                                                                         | Only the owner                          |
| Season                  | Season name                                                                                |                                         |
| Season                  | First day; Last day                                                                        |                                         |
| Season                  | Make this the current season                                                               | Pages open on it                        |
| Season                  | Show it / Hide it again                                                                    | Visible to visitors or not              |
| Season                  | Archive this season                                                                        | Locks it for good                       |
| Season                  | Start a season (name, short name, dates, carry over teams)                                 |                                         |
| Season                  | Divisions                                                                                  |                                         |
| Season                  | Smallest roster; Largest roster                                                            |                                         |
| Season                  | Rosters lock on                                                                            | After it, only admins change rosters    |
| Season                  | Each player on a team wears a different number                                             |                                         |
| Game rules              | Game format; Minutes in each half or quarter                                               |                                         |
| Game rules              | Minutes of each overtime                                                                   |                                         |
| Game rules              | Clock                                                                                      |                                         |
| Game rules              | Stop clock in the last minutes; Those last minutes are of                                  |                                         |
| Game rules              | With a stop clock: running clock once a team leads by                                      | The lead that starts it                 |
| Game rules              | Team fouls start again                                                                     |                                         |
| Game rules              | Bonus from team foul number                                                                | Free throws for the other side          |
| Game rules              | Double bonus from team foul number                                                         | Two shots from this foul                |
| Game rules              | Personal fouls that put a player out                                                       |                                         |
| Game rules              | Full timeouts; Short timeouts; Timeouts are given                                          |                                         |
| Game rules              | Timeouts in each overtime; unused timeouts carry over                                      |                                         |
| Scoring and stats       | How games are recorded                                                                     | What is offered first                   |
| Scoring and stats       | Statistics kept                                                                            |                                         |
| Scoring and stats       | Games needed to be ranked                                                                  | 0: ranked from the first game           |
| Scoring and stats       | Which games a scorekeeper may score                                                        |                                         |
| Scoring and stats       | How long a scorekeeper may reopen a game                                                   | To fix an early "End game"              |
| Scoring and stats       | Scorekeepers may change a game's format                                                    | Or they ask an admin                    |
| Standings               | Rank teams by; Points for a win, a tie, a loss                                             |                                         |
| Standings               | Columns the public table shows                                                             |                                         |
| Standings               | When teams are level (first to fourth tiebreaker)                                          |                                         |
| Standings               | Ties                                                                                       |                                         |
| Standings               | Forfeit scores; Count forfeit scores in point difference                                   |                                         |
| Privacy and public site | Names on public pages                                                                      |                                         |
| Privacy and public site | Children's full names                                                                      | Only with parents' agreement            |
| Privacy and public site | Adults may ask for initials                                                                | Children always may                     |
| Privacy and public site | Scorekeepers see full names                                                                |                                         |
| Privacy and public site | Teams choose who sees their statistics                                                     |                                         |
| Privacy and public site | Who sees a new team's statistics                                                           | Until the team chooses                  |
| Privacy and public site | Player pages                                                                               |                                         |
| Privacy and public site | Hide from search engines                                                                   | Never shown if children play            |
| Privacy and public site | The notice on public pages                                                                 |                                         |
| Privacy and public site | Where members land first                                                                   |                                         |
| Privacy and public site | Publishing (Publish, Archive, Un-archive)                                                  |                                         |

The long explanations stay, on each setting's own page. The privacy confirmations and the "what this changes" notes keep their wording where they protect children, because they are safety text. 2.267's test checks this list against the message files.

## 5. The set-up screens (2.269)

These are shown the first time an owner opens a league that has not been set up. Each has a thin progress line, one question, a main button and **Skip**. Nothing is lost by skipping: every answer is in League settings later.

| Screen | Question                                       | Choices                                                                                                                                                                           |
| ------ | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | What kind of league is it?                     | The four answers (section 1). Next, or Skip (= I'll set it all myself).                                                                                                           |
| 2      | (Kind) league: starting settings               | About seven lines (picture 2): the two words, game, clock, bonus, how games are recorded, statistics, who plays. Tap a line to change it, "All settings", "Looks right", or Skip. |
| 3      | How many districts? (in the league's own word) | A number with − and +, then about how many teams (kept for "Generate schedule"). "You can name them later." Next, or Skip.                                                        |
| 4      | Your league's name and place                   | Name, city, time zone (filled from the browser). Done, or Skip.                                                                                                                   |

As built (step 2.269) there are five screens, in this order: the kind of league; name and place; who plays (the answer already saved chosen, the preset's only when none is); how many groups and about how many teams ("schools" for the school kind); then the starting settings (game in the preset's word for a period, clock, bonus, mercy rule, team fouls, how games are recorded, statistics, the group word, who plays, each line leading to its own section). Five, not four, because who plays has its own screen (moving to adults asks for a confirmation) and the divisions screen has its own. Before the set-up is finished, a word for a group of teams the admin typed is kept whatever kind is chosen. The set-up is offered only to a league made empty (`league:make --empty`); a league made with its season, or holding transferred games, counts as set up.

## 6. Pictures

The six mock screens are listed under "What it looks like". They are drawn by `node docs/design/mocks/render.mjs` from the HTML in `docs/design/mocks/`. The Al-Hadi pictures and the comparison page (`comparison-1280.png`) are taken from the tracker run on this computer with a throwaway database, with every real name swapped for a made-up one. They stay off git (`.gitignore`) because they show a real school's pages, and they sit in the lead's `.local/design-2.270/`. No live site was opened.

## 7. Decided for you, waiting for your yes

These are pending decision files in `docs/specs/v1/decisions-pending/`:

- **S-233** The four answers and their lines (section 1). Skip means "I'll set it all myself". Who plays, unanswered, counts as under-18s.
- **S-234** The six sections and their names (section 4), the two "who sees statistics" settings under Privacy, and one preset control under League.
- **S-235** A new word, "team", joins the league's own words, so a school league can say "school".
- **S-236** A youth league starts on final scores with points and fouls only, and with no running clock when far ahead.
- **S-237** A school's "keeps statistics" switch (section 3).

The technical ones are T-814 (where presets live) and T-815 (how the pictures are made).
