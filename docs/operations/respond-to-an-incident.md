# Responding to an incident

An **incident** is anything that is going wrong for real people: the site is down or wrong during a game, a score or a person's details were changed or seen by someone who should not have, a password or key may have been seen, or a person writes in to say something is wrong. When in doubt, treat it as one.

The founder is the person responsible until there is a team (T-84). The lead (an AI session the founder starts) helps read the screens and the logs; it never holds a password or a key, and never touches the live sites on its own (CLAUDE.md).

> **Drilled on 2026-11-29 on made-up data** (step 2.214, T-165): what was done, what was found, and what was not drilled are at the end of this page, under [The drill](#the-drill). The steps that need the founder's own accounts or the live sites are marked **not drilled: needs the founder**.

> Database lost or damaged and holding real leagues: [restore the database](restore-the-database.md) (step 2.210); the test copy is made again instead.

## The first hour, on one page

Wanted before the first real account (Al-Hadi's coach and scorekeepers). Do these in order. Write the time beside each as you go. Everything the first hour needs is on this part of the page.

1. **Write down the time you first knew**, and how (a phone alert, an error report, a message from someone). Our own clock starts here: we aim to tell each league affected within 24 hours of it (step 6).
2. **Is a game being scored right now?** If yes, the scorekeeper keeps scoring: taps are kept on the device and saved when the connection comes back. Do not switch anything off mid-game unless people's details are being seen or changed by the wrong person. A wrong tap is not an incident: **Undo** on the tracker takes back the last play, and an **End game** tapped by mistake is put right with **Reopen game** (see [Stopping it](#stopping-it)).
3. **Stop it from getting worse** with the smallest switch that stops it: take one person's access away before taking a site down. The three a first hour most often needs:
   - **Someone is in who should not be:** League settings → **Admins**, **Remove access** beside their name; it asks once, then ends their open session at once.
   - **The wrong person is scoring a game:** Games → **Scorekeepers**, **Take off** beside their name.
   - **The website must stop answering at once:** in Render, the web service, Settings, **Suspend** (the button's name to confirm); **Resume** puts it back. The founder does this, never an AI session.

   Every other switch, and those **not built yet**, are in [Stopping it](#stopping-it). If the database looks spoiled or lost: do not make a new project and do not delete one; go to step 4.

4. **Start a session with the lead:** open the Claude app, start a new session on this repository, and say "there is an incident: read docs/operations/respond-to-an-incident.md". Then say what you saw. Do not paste a password, a key or a person's details into the chat.
5. **Start the record** (see [What is written down afterwards](#what-is-written-down-afterwards)) in your own private notes, never in this repository, which is public.
6. **If any person's details may have been seen, changed or lost**, tell the owner of each league affected without undue delay: we aim at 24 hours from step 1, so the league can meet its own duties, which may include telling an authority within 72 hours of its own learning. Until the lawyer answers, this is what we do, not a legal answer ([Telling the leagues affected](#telling-the-leagues-affected)). A two-line version, for an email or a message, until the full one below is sent:

   > On [date] we found that [what happened, in one sentence], and it touched [which details] of your league; we have [what we did] and will write again by [date] with the full account.
   > You may have duties of your own about this, such as telling an authority or your league's people: reply, or call me on [number], and we will help.

   If the platform's own data (accounts, sign-in emails, logs) was involved, the platform itself may have to tell an authority and the people affected: say so to the lead at once.

7. **Continuous backup (T-153) is a cost, and the answer is yours, but it is for next time.** Supabase's continuous ("point-in-time") backup, a paid add-on (price to confirm on the day), helps only from the moment it is switched on: switching it on during an incident brings back nothing lost before. On the free plan there may be no copy at all to go back to (to confirm on the plan in use). So the lead may ask you whether to switch it on, for the next incident; until you say yes it is off.

## Noticing

What tells us something is wrong:

- **The phone alerts and the dashboard** of [What is watched, and who is told](what-is-watched.md): the site is down, the error rate spikes, a job waits too long or fails for good, the queue loses its database, the database is nearly full, emails bounce. **Not built yet:** none of these accounts (Sentry, the uptime checker) exists, so today no phone rings by itself (step 2.209).
- **The health check**: `/api/v1/health` on the website answers `200` and `"ok"` when it is well, `503` when its database does not answer (`apps/web/src/server/health.ts`). Anyone can open it in a browser.
- **The programs' own log lines**, in Render's **Logs** for the website and the worker. With `ERROR_REPORTS=log` each error is also one scrubbed line (no email addresses, tokens or passwords).
- **A league's own list of latest changes**: League settings → **Activity log** (`/<league>/admin/settings/activity`) shows who changed what and when in that league. It is how a wrong score or a removed admin is traced.
- **A person writing in**: a coach, a scorekeeper, a parent or a league's owner, by email or a message to the founder. Thank them, write down the time and their words, and do not ask them for a password.
- **The Al-Hadi tracker** (`apps/live-stats`) has none of the above: it is noticed by the scorekeeper seeing **Not connected** or **Signed out** under the buttons, or by someone saying a score looks wrong ([live stats hosting](live-stats-hosting.md), "If something goes wrong").

## Stopping it

Use the smallest switch that stops the harm. Every switch here exists today, unless it says **not built yet**.

### Inside a league (its owner or an admin, on the website)

| What is wrong                                       | The switch                                                                                                                                                                                                                                        | Where                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| An admin, scheduler or scorekeeper should not be in | **Remove access** beside their name; it asks once, then ends their open session at once                                                                                                                                                           | League settings → **Admins**                 |
| An invitation went to the wrong address             | **Cancel invitation** beside it                                                                                                                                                                                                                   | League settings → **Admins**                 |
| The wrong person is scoring a game                  | **Take off** beside their name on the game, or **Take over scoring** on another device. Before taking over, try to bring the first device back online, or write its score down: plays it has not sent yet are lost when another device takes over | Games → **Scorekeepers**; the game's tracker |
| A score or a box score is wrong                     | Reopen the game and correct it; every change is in the **Activity log**                                                                                                                                                                           | The game's page, as an admin                 |
| The whole league should stop changing for now       | **Archive** the league: it stays visible and nothing in it can be changed until it is un-archived. **Archive: not during a game**: it stops the scoring too                                                                                       | League settings → **Publishing**             |
| A play was tapped by mistake                        | **Undo** on the tracker takes back the last play                                                                                                                                                                                                  | The game's tracker                           |
| **End game** was tapped by mistake                  | **Take back End game** while it shows; after that, **Reopen game**, then **By mistake** for the reason, and **Reopen the game**                                                                                                                   | The game's tracker, on its final panel       |
| A person's details must go                          | **Remove from the league list**, or **Erase this person** then **Erase for good**                                                                                                                                                                 | People → the person's page                   |

### The whole website (the founder, in Render and Supabase)

| What is wrong                                   | The switch                                                                                                                                                                               | Page                                                                                                                                                                                                |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A new version broke something                   | Go back to the previous version: `npm run release -- --hosted` at the earlier commit, then deploy that commit on Render                                                                  | [Releasing and going back](releasing-and-going-back.md), section 4                                                                                                                                  |
| A password or key may have been seen            | Change it, the founder typing the new value                                                                                                                                              | [Rotating a secret](rotating-a-secret.md)                                                                                                                                                           |
| The database is spoiled or lost                 | **Do not make a new project and do not delete one.** Stop, start a session with the lead, and follow the restore page with the lead beside you; its first step suspends the real website | [Restore the database](restore-the-database.md) (step 2.210, not yet followed on the test copy). [Restoring the database](restoring-the-database.md) is for the test copy only, never for real data |
| The website must stop answering at once         | Render, the web service, Settings, **Suspend** (the button's name to confirm); **Resume** puts it back                                                                                   | [Restoring the database](restoring-the-database.md), step 1                                                                                                                                         |
| A league made by mistake (still a draft)        | `npm run league:remove` asks for its short name and removes it                                                                                                                           | [Make a league](make-a-league.md)                                                                                                                                                                   |
| One league must be taken down (abuse, a breach) | The rule exists (a suspended league is read-only and "not found" to the public, U-9), but no screen or command uses it                                                                   | **not built yet**                                                                                                                                                                                   |
| Sign every person out at once                   | No switch                                                                                                                                                                                | **not built yet**                                                                                                                                                                                   |
| Stop new sign-ups for a while                   | No switch                                                                                                                                                                                | **not built yet**                                                                                                                                                                                   |

### The Al-Hadi tracker (the founder only; it holds real games)

| What is wrong                         | The switch                                                                                                    | Page                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| The scorer passcode may be known      | Set a new one in Supabase's SQL Editor with `live_stats.set_scorer_passcode(...)`: every device is signed out | [Live stats hosting](live-stats-hosting.md), section 3                 |
| A new version of the tracker broke it | Publish the earlier version again; never around a game                                                        | [Releasing the scoring pilot](scoring-pilot-release.md), section 3     |
| The site will not load during a game  | Score on a laptop with `npm run dev:stats`, then copy the game up with `npm run stats:copy`                   | [Live stats hosting](live-stats-hosting.md), "If something goes wrong" |

No AI session runs any of the tracker's switches, or the website's in Render or Supabase: the founder does, with the lead reading the screen beside them.

## Who is told, and how

| Who                                   | When                                                                                                         | How                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| The founder                           | At once: they are the person responsible (T-84)                                                              | The phone alert, or whoever noticed calls or messages                                             |
| The lead                              | As soon as the founder can start a session                                                                   | A session the founder starts; no secret in the chat                                               |
| The owner of each league affected     | Without undue delay if personal data is involved: we aim at 24 hours from first knowing                      | Email from the founder's own address, with the template below                                     |
| The scorekeeper or coach of a game    | When it touches the game they are at                                                                         | A call or a message: what to do now, in one line                                                  |
| An authority, and the people affected | Only for the platform's own data (accounts, sign-in emails, logs): the platform itself may have to tell them | The founder, with the lead, as soon as it is known; until the lawyer answers, nothing is promised |
| The people of a league                | The league's owner decides, as it is their league                                                            | The league's own way of telling its people; we offer the wording                                  |

## Telling the leagues affected

**What we do until the lawyer answers** (LEGAL-BRIEF, question 13; S-160). This is our procedure, not a promise of any legal result.

- **A league's data** (its people, its games, its scores): the league is the one responsible for its people's details. We tell its owner without undue delay, and aim at 24 hours from our first knowing, so the league can meet its own duties. Those may include telling a data-protection authority within 72 hours of the league's own learning (the UK and EU GDPR, for example): that is the league's clock, and the league decides.
- **The platform's own data** (accounts, sign-in emails, logs): here the platform is the one responsible. The platform itself may have to tell an authority and the people affected. The founder starts a session with the lead at once.
- **Where the data is, and whose it is.** It is kept in the US, and leagues include children under 13: US state breach laws and children's privacy rules may add duties of their own, with their own deadlines. Write down where the people affected live, if known.

The founder sends the message, in their own name. Plain words; no guessing; say what is not known yet. It says what happened, what data, what we did, what the league may need to do, and how to reach us.

> **Subject: Something went wrong with your league on SR Leagues**
>
> Hello [name],
>
> On [date] at [time] we found that [what happened, in one sentence: for example, "a scorekeeper's access was used by someone else"]. It affected [which of your league's details: names, emails, scores], from [when] to [when].
>
> What we have done: [the switch, in plain words]. It is stopped as of [date and time].
>
> What we do not know yet: [anything not known]. We will write again by [date] with what we find.
>
> What you may need to do: depending on where your league and its people are, you may have duties of your own, such as reporting this to an authority or telling the people affected. You decide whether and how to tell your league's people; we can help with the wording.
>
> Reply to this email, or call me on [number], with any question.
>
> [the founder's name], SR Leagues

## What is written down afterwards

A dated record for every incident, kept in the founder's own private notes (a folder named `incidents`, one note per incident, named `<date> <a few words>`). **Never in this repository**: it is public, and a record can name people or a weakness not yet mended (T-660). What is fixed lands in the repository as an ordinary step, without the weakness written out until it is mended.

The fields, each with a date and time where one fits:

- **When we first knew**, and how (the alert, the report, the person and their words).
- **What happened**, in plain words, and **when it started** if known.
- **Who and what was affected**: which leagues, which kinds of details (names, emails, scores), how many people.
- **What was done to stop it**, which switch, by whom, at what time.
- **Who was told, and when**: each league's owner, with the hours since "first knew" (we aim at under 24 where personal data was involved); and any authority or people told for the platform's own data.
- **What changed so it does not happen again**: the step or decision that mends it, once it has a number.
- **What is still open**, and who is waiting for what.
- **Closed on**: the date the founder agrees it is over.

## The drill

**Drilled on 2026-11-29 on made-up data** (step 2.214), on this computer, by a builder session, with the website on its made-up database (`APP_ENV=local`, `LOCAL_DATA=made-up-database`, `ERROR_REPORTS=log`, started with `npm run dev:web` at `http://127.0.0.1:3000`).

What was done, step by step, and what was found:

1. **Noticing.** `/api/v1/health` answered `200` with `"status":"ok"` and its database check `"ok"`. The league's home (`/lakeside`) answered `200`; League settings → Activity, Admins and Games → Scorekeepers each sent a signed-out visitor to sign in (`307` to `/signin`), as they should. **Found:** on the made-up database the seed leagues are `lakeside` and `larkvale`, not `/north-valley` (that one is the stand-in's), so the drill uses `/lakeside`. No phone alert or error report exists to notice with (step 2.209): written above as **not built yet**.
2. **Stopping it, inside a league.** Each switch was used in a real browser on made-up data by the kept browser tests, run with `node scripts/run-web-browser-tests.mjs <name>`: **Remove access** and **Cancel invitation** (`admins-invitations-test`, 89 checks passed: removing access asks first, then ends the person's open session at once), **Take off** (`scorekeepers-test`, 14 checks), **Take over scoring** (`takeover-question-test`, 30 checks), and the **Archive** question in Publishing (`publish-league-test`, 30 checks). **Found:** the first draft of this page named three buttons by words they do not carry ("Cancel", "Take over", "Remove the person") and said erasing a person had no screen; it has one (**Erase this person**). All four are mended above.
3. **Stopping it, the whole website.** Looked for in the code, not run: no screen or command suspends one league (the rule is in `packages/core/src/modules/leagues/league-states.ts`, by "platform"), signs everyone out, or stops sign-ups. Each is marked **not built yet** above.
4. **Who is told, the message to a league's owner, the record.** The template was filled in once for a made-up league with made-up times, and the record's fields were filled in once in a scratch note on this computer, then deleted. Nothing was sent.

**Not drilled: needs the founder.** Every switch in Render or Supabase (Suspend, going back, rotating a secret, restoring), the tracker's switches, a real phone alert, and the email to a league's owner. They are followed in the supervised session the founder starts with the lead beside them.
