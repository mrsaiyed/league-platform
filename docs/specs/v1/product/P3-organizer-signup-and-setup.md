# P3 — Organizer sign-up and setup

[Spec home](../README.md) · Decisions O-1 to O-11

This is the path from "I want to host a league" to a live league. The targets: an organizer sees a draft of their own site within **5 minutes**, and can publish within **30 minutes**, without talking to us.

## 1. Starting

The organizer clicks **Start a league** on `oursite.com`. Four short steps follow. Each step saves as it goes, so closing the tab and returning later resumes at the same place. Steps 3 and 4 can be skipped.

### Step 1 — You

- Enter an email address, type the 6-digit code we send to prove it is yours, and choose a password. Or "Continue with Google".
- Enter your name.
- If the email already has an account (they play in another league here), they are simply signed in. No second account is created.

### Step 2 — Your league

| Field          | Notes                                                                                                                                                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| League name    | "Faraj League"                                                                                                                                                                                                                                                            |
| Address        | Suggested from the name: `oursite.com/farajleague`. Checked as they type; alternatives offered if taken.                                                                                                                                                                  |
| Sport          | Basketball (the default), soccer, volleyball, baseball, softball, football, flag football, or another sport with its name typed (B-6, S-285). Only basketball has live scoring: every other sport starts final score only, with its own draws and points, all changeable. |
| Kind of league | Recreational (adult), school, youth, or "I'll set it all myself". The answer brings a preset (S-228).                                                                                                                                                                     |
| Who plays?     | Adults, under-18s, or both. This sets privacy defaults ([P6](P6-registration-and-accounts.md) section 7).                                                                                                                                                                 |
| Where          | City. Time zone is filled in from the browser and can be changed.                                                                                                                                                                                                         |

**S-228 (agreed, the founder's own words of 2026-11-30): the kind of league brings a preset.** A preset is a named bundle of starting values, kept as data: the words for division and team, divisions or none, period length and count, the clock, the mercy rule, team fouls and the bonus, overtime, the statistics kept, how names are shown, who plays, and the tie-breakers. Recreational takes its values from Faraj's settings, school from the published UIL/NFHS rules; youth and "I'll set it all myself" are the others. Every value stays the admin's to change, and the presets' table, with the source of each value, is designed in step 2.270. The school type is also an association's shape (S-230, [P9](P9-faraj-and-tcsaal.md) section 3). Until self-serve sign-up exists, these questions are the short set-up an owner is offered in the admin (step 2.269). In that set-up the kind chosen on the first screen preselects who plays on the who-plays screen (a school league: under-18s), unless the admin answered that screen earlier in the same set-up; the preselection saves nothing, the screen's "Next" saves what is chosen, and the starting settings show who plays as it will be saved (S-255, decided for you; step 2.277).

### Step 3 — Your look

- Upload a logo (optional). We read its main colors and propose a palette.
- Choose one of a handful of starting designs. Each is a complete, good-looking site.
- A live preview of their home page, with their name, logo and colors, updates as they choose.

### Step 4 — Your first season

| Field                    | Notes                                                                                                                                                       |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Season name              | Suggested from today's date: "Fall 2026"                                                                                                                    |
| Rough dates              | Optional                                                                                                                                                    |
| How do teams get formed? | "I already have my teams" · "Players sign up, then I place them on teams" · "Players sign up, then we hold a player draft" · "Captains sign up whole teams" |
| About how many teams?    | Used to pre-size things; changeable                                                                                                                         |

Then: **Create my league.**

## 2. Landing in the admin

They arrive at `oursite.com/{league}/admin`. The league exists **unpublished** (its status is called "draft", which has nothing to do with a player draft): its real address works, but only the league's own staff can see it: the owner, admins and everyone else with an admin area, such as a scheduler or registrar they invite to prepare (U-9). To anyone else it is "not found", as if it did not exist. At the top is a checklist built from their step 4 answer. For "players sign up, then we hold a player draft" it reads:

1. **Set your league's rules** — game format, clock, fouls, standings and tiebreakers. A preset gets this done in a minute. It comes first because brackets, standings and the live tracker all follow from it ([P7](P7-teams-schedule-gameday.md) section 1).
2. **Set up registration** — choose what to ask, then open it.
3. **Add your teams** — names, colors, captains.
4. **Make your site yours** — pages, sections, wording.
5. **Invite your helpers** — other admins and scorekeepers.
6. **Publish** — make the site public and get a link to share.
7. _After registration closes:_ **Run your draft.**
8. _After teams are set:_ **Build your schedule.**

Each item opens the right admin area and ticks itself when done. The checklist is a guide, not a gate; items can be done in any order. Most leagues do not hold a player draft. For any other answer in step 4 the "Run your draft" step is simply absent, and so are the Draft page and menu item ([P7](P7-teams-schedule-gameday.md) section 3).

**O-1 (decided for you, reworded November 12): before it is published, the site is never blank.** This is about the unpublished site, not the player draft. Empty sections show a friendly placeholder that only admins see ("Your schedule will appear here once you build it"), so the organizer always sees the shape of the finished site. Sections with nothing in them are hidden from the public after publishing.

**O-2 (agreed): an organizer can fill the unpublished site with sample teams and games in one click, and remove them in one click.** People understand a site far faster when it has content. Sample data can never be published; publishing asks them to remove it first.

## 3. Publishing

**Publish** runs a readiness check and shows two lists.

- **Must fix** (blocks publishing): sample data still present; no contact email for the league; for a league with under-18s (a youth or mixed league, or one where anyone is recorded as a child), privacy choices not confirmed, which means "Names on public pages" has not been saved by the league itself. When children come into an adult league (adults to under-18s or both), the same save puts its privacy choices back to a youth league's start (a confirmed "children in full" to no, a saved "full names" cleared, the listing off); a published league stays published and League settings shows this item until an admin confirms them (S-96, decided for you, pending). The same holds when an adult league records its first child (a new or changed person, a person back from the bin, a time zone that makes someone a child): in that save a confirmed "children in full" goes back to no and a saved "full names" is cleared, so the child is shown by first name and last initial until an admin confirms again, and the screen that recorded the child says so; a second child changes nothing (S-109, decided for you, pending). The sample-data check comes with the step that brings sample data (O-2): until then there is none to find (decided for you at step 2.240, pending). Each item not met refuses publishing with its own sentence saying where it is put right. An adult league with no recorded child cannot give that confirmation at all: a yes sent anyway is refused in plain words and nothing is saved (T-402). The saves that may record a first child, put a person in the bin or give that yes take turns, one at a time for one league, so none of them decides on what another is changing; the league's other saves do not wait for them (T-403).
- **Worth a look** (does not block): no teams yet, no schedule yet, registration not opened, no logo.

After publishing they get: the public link, a QR code to print, a ready-made image for sharing in group chats and social media, and a suggested first message to send.

**O-3 (agreed): publishing the site and opening registration are separate switches.** Many leagues want the site up, with dates and rules, before sign-ups open.

## 4. Bringing an existing league over

Most organizers already have a season under way or years of history.

- **Spreadsheet import** for teams, players and games. They download our template, or paste straight from their own sheet and match the columns. We show what will be created and what looks wrong before anything is saved. An import can be undone as a whole. The template is one CSV file for every league, linked from the fixture import screen: one row naming the columns (Game number, Round, Date, Time, Home, Away, Venue, Home score, Away score), the same file the demo-shaped seed league's import fills in (**S-274**, decided for you; step 2.144). In a people-and-teams file, rows with the same name and the same birth date, or none, are never merged unasked: the preview asks for each such group whether the rows are one person (added once, on every team they name) or different people (one for each row), and nothing is added while a group has no answer (**S-295**, decided for you; step 2.296). The preview's count of people counts each group by its answer, and while a group has none it says the fewest and the most ("… people, or up to M if the same-named rows are different people"; step 2.298).
- **Past seasons**: final standings, champions and award winners can be entered or imported so history and trophy displays are complete from day one.
- **Hands-on migration** for the first leagues. For Faraj we write a one-time transfer from its existing database ([P9](P9-faraj-and-tcsaal.md)).

**O-4 (agreed): import is part of the first release, not an extra.** A product that only works for brand-new leagues has almost no customers.

## 5. The yearly rhythm

A league's life after setup repeats:

1. **Start a new season** — copies the previous season's settings, registration form and site. The organizer chooses whether teams and rosters carry over or start fresh.
2. **Registration opens**, people join ([P6](P6-registration-and-accounts.md)).
3. **Teams are formed** — placed by hand, drafted, or registered as teams ([P7](P7-teams-schedule-gameday.md)).
4. **Schedule is built and published.**
5. **Games are played and scored**; standings, statistics, reminders and recaps run by themselves.
6. **Playoffs**, champion, awards.
7. **Season is archived.** It stays on the site under the season picker, read-only. **O-12 (decided for you, November 14):** read-only means nothing in it changes except a correction with a reason, by someone allowed to correct games (S-7), so a wrong old score can still be put right and shows as corrected. A correction left open on a game lets in only someone allowed to correct games; a scorekeeper is refused and is not offered the score (T-389), and a correction opened before archiving stays the correcting admin's to finish. A season hidden from visitors cannot be archived: show it first, or leave it hidden (T-388), so archiving never changes whether visitors see a season. A new season starts in the program the admin is working in, copying that program's current season.

**O-5 (agreed): the admin home always shows "what needs you now"** for the current point in this cycle, not a wall of charts ([P4](P4-admin-dashboard.md) section 2).

## 6. Paying us

- Nothing is charged before stage 5 (B-5), and there are no published plans for now (B-4). Each league carries a record of what was agreed with us: the price, the term, and any limits. Our own staff write it and the league's owner can read it, before the first outside league joins ([T10](../technical/T10-build-order.md) stage 4). **S-347 (decided for you, December 5):** its limits include the monthly email allowance (T-141) as a number set for each league; the owner reads it beside the count of emails sent this month. No one number is imposed on every league for now.
- Fair-use limits (email volume, storage) apply to every league. Reaching one shows a plain message and tells us; it does not cut anything off.
- When a league does pay, it pays **by invoice**: our payment provider emails the invoice (Stripe Invoicing, T1), and its pay link opens a page the provider hosts, where the league pays. These are one thing, said here once; the legal brief's "by invoice" means this. We never see card numbers.

**O-6 (agreed): a limit or a missed payment never interrupts a season in progress.** Games already scheduled can always be scored, and the public site stays up. What is paused is adding more: new teams, new seasons. The organizer gets 14 days of notices before anything is paused.

## 7. Ownership and leaving

- **O-7 (agreed):** a league has exactly one owner. The owner can make as many admins as they like, each with the same access as the owner except for three things only the owner can do: hand over ownership, delete the league, and (once money is collected) change where it is paid out. The owner can hand ownership to another admin, who must accept. Until they accept nothing changes, and the owner can withdraw the offer; one offer is open at a time and it does not expire; on the offer the owner chooses whether they stay an admin once it is accepted, staying being the default (S-185, S-187); it works in any state of the league (S-186); the accept also turns off "Show our contact email on the site", so the former owner's email does not stay public; the new owner ticks it again (S-290, decided for you, pending); the owner, and only the owner, cannot leave the league: they hand it over or delete it first. Offering and accepting each ask for the password again (T-70, T-706 to T-710). Every team also has a captain or coach with their own team tools ([P4](P4-admin-dashboard.md) section 4).
- **O-8:** if an owner disappears (no sign-in for a long period and no response), another admin can ask us to transfer ownership. We verify with the league's contact details and wait 14 days before acting.
- **O-9 (agreed):** an owner can export everything at any time: teams, people, registrations, games, statistics, site content, as spreadsheet files. In plain terms: a league's data is never trapped with us. If they leave, they take all of it.
- **O-10:** an owner can delete the league. It is hidden at once, kept for 30 days in case of regret, then erased. People's accounts are not deleted; only their records in that league are. Only the owner can, in any state of the league, on League settings → Delete this league, by typing the league's name and their password again on that one form (S-147, T-617, T-625); the page says plainly that the league is hidden at once and can be put back by our staff within 30 days, and, when a game of the league is being scored right now, that deleting stops it; the owner then lands on their own home, told so; within the 30 days our staff put it back on request, exactly as it was, with the staff tool `node scripts/restore-league.mjs` (a preview first, then `--apply`; refused after 30 days) (S-148); then the nightly timer erases it whole (T-613 to T-618); until then its jobs do nothing, and putting it back queues their unfinished work again (T-626 to T-628). A change that was being saved at the very moment of deleting may still land in the deleted league; it does nothing, the erasure takes it, and putting the league back brings it back as saved (T-629). If the owner deletes their own account while the league is deleted, its 30 days end then: it can no longer be put back and the next night's erasure takes it (S-150). While it is deleted, a signed-in person who was part of the league is told plainly that it has been deleted; anyone else is told it is not found (T-619).
- **O-11 (decided for you, November 14): an owner cannot delete their own account while they own a league.** The league would be left with no one to run it. They first hand the league to another admin (O-7) or delete it (O-10), whichever they prefer, and the screen says so. Nothing is decided for them. A league they have already deleted does not stop them (S-150, decided for you, step 2.133): their right to erase comes first, so deleting their account ends that league's 30 days at once (our staff can no longer put it back, and the next night's erasure takes it whole; the platform log keeps when it was deleted and that this account's erasure ended the 30 days, T-630), and the account page says so, naming each such league, before they confirm. The password is typed again on the same form (T-692). (The account page's "Delete my account" does this since step 2.133: asked first, it names each league the person owns, "hand it over or delete it first", or the deleted ones whose 30 days it ends, then asks for the password again and signs the person out.)

## 8. Before self-serve sign-up exists

Until stage 5 of the [build order](../technical/T10-build-order.md), the public **Start a league** button is not live. We create each league ourselves using an internal version of the same four steps. This is deliberate: the first leagues are set up side by side with their organizers so we learn where the steps confuse people before strangers meet them.

One exception, for testing only (S-284, T-923, step 2.289): on the practice site and the test copy, never on the live site, a signed-in person's account page offers **Start a league** when the platform setting `START_A_LEAGUE` is on. It asks the league's name, its short name (made from the name when left empty, checked as our own tool checks it) and its time zone, makes a draft league that person owns with nothing else in it, and takes them straight to the set-up (§1 steps 2 to 4 are asked there). One person may start at most a few a day (`START_A_LEAGUE_PER_DAY`, 3 by default). With the setting off, nothing of it is shown or reachable.
