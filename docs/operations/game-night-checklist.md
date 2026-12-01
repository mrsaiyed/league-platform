# The game-night checklist

For whoever is watching a game night on our side: the founder, until there is a team. For each of the first leagues' first few game days, someone on our side watches during the games (T-160). It also holds the checklist of the rehearsal game (step 2.82, T-123, T-190), so there is one list, not two (T-662).

If something goes wrong, follow [responding to an incident](respond-to-an-incident.md). Its first rule holds here too: a scorekeeper keeps scoring; plays are kept on the device and sent when the connection comes back.

> **Drilled on 2026-11-29 on made-up data** (step 2.214, T-165): what was done and found is under [The drill](#the-drill). The steps that need a real phone, the founder's accounts or the live sites are marked **not drilled: needs the founder**.

> Database lost or damaged and holding real leagues: [restore the database](restore-the-database.md) (step 2.210); the test copy is made again instead.

This page is for the platform's website. The Al-Hadi tracker (`apps/live-stats`) has its own game-day list in [live stats hosting](live-stats-hosting.md), "Game day"; follow that one for it.

## The day before

- [ ] **No release.** Nothing is released around a game ([releasing and going back](releasing-and-going-back.md); CLAUDE.md). If one is planned, move it.
- [ ] **The health check answers.** Open `https://<the website>/api/v1/health` in a browser: it says `"status":"ok"` and its `database` check `"ok"`. A free instance that has gone to sleep takes a while to wake: open it again after a minute.
- [ ] **The league's pages open signed out**: the league's home and the schedule, with the night's games on it.
- [ ] **Every game has its scorekeeper.** As an admin, Games → **Scorekeepers**: each of the night's games has a name. Each scorekeeper has signed in once on the device they will score on.
- [ ] **The scoring devices** are charged, and each knows the Wi-Fi or a phone hotspot.

## Before the first game

- [ ] **The watch line** of [what is watched](what-is-watched.md), "The game-night watch": open the dashboard and the error reports, check the website's health check answers `200`, and keep the phone with its alerts on until the last game is decided. **Not built yet:** no dashboard, error report or phone alert exists until the Sentry and uptime-checker accounts are opened (step 2.209); until then the health check, opened by hand every half hour, is the watch.
- [ ] **Each scorekeeper opens their game** from the schedule (**Live**) and sees the rosters. (**Fill in stats** beside it is for entering the box score after the game.)
- [ ] **One device watches signed out**: the game's live page open on a phone that is not signed in, to see what parents see.

## During the games

- [ ] **Read the top line of the scorekeeper's screen** now and then: **All saved** means every play is on the server; **plays waiting to send** means keep scoring, they are kept on the device and sent in order once the connection is back.
- [ ] **Do not close the tab, clear the browser's data or use a private window** while plays are waiting.
- [ ] **A scoring device dies or is lost:** first try to bring it back online, or write its score down: plays it has not sent yet are lost when another device takes over. Then, on another signed-in device, open the game and tap **Take over scoring**. The first device stops scoring.
- [ ] **A wrong tap:** **Undo** on the tracker takes back the last play. An **End game** tapped by mistake: **Take back End game** while it shows; after that, **Reopen game**, **By mistake** for the reason, then **Reopen the game**.
- [ ] **Archive: not during a game.** Archiving the league stops its scoring too.
- [ ] **The wrong person is scoring:** an admin, Games → Scorekeepers, **Take off** beside their name.
- [ ] **The site does not answer:** keep scoring (plays are kept), note the time, check the health check, and start [responding to an incident](respond-to-an-incident.md).
- [ ] **Write down anything odd** with its time: a wrong score, a slow page, a message from someone.

## After the last game

- [ ] **Every game is ended** in the tracker, and each shows its final on the schedule and its box score.
- [ ] **The standings** show the night's results.
- [ ] **A wrong score** is corrected by reopening the game as an admin; League settings → **Activity log** shows each change.
- [ ] **The phone alerts stay on** until the last game is decided, then the watch ends.
- [ ] **Anything odd** written down during the night goes into the incident record if it was an incident ([what is written down](respond-to-an-incident.md#what-is-written-down-afterwards)), or to the lead in the next session if not.

## The rehearsal game (once, before the first real game)

Step 2.82's rehearsal checklist (T-123, T-190, T-213): a full game scored on real phones and tablets before a real one. Do everything above, and also:

- [ ] **Real phones and tablets**, at least one of each, scoring and watching.
- [ ] **A bad Wi-Fi test**: mid-game, turn the scoring device's Wi-Fi off for a minute and keep scoring; the top line says plays are waiting; turn it on; it says **All saved**, and the live page catches up.
- [ ] **The tab closed mid-game** and opened again: the score and the plays are as they were.
- [ ] **A take-over**: score a few plays on a second device with **Take over scoring**, then check the box score has them all once.
- [ ] **Score it twice for the first real game**: the current tracker keeps running throughout (T-213), so two scorekeepers score the first real game, one on the platform and one on the current tracker, and the finals and box scores are compared afterwards.

## The drill

**Drilled on 2026-11-29 on made-up data** (step 2.214), on this computer, with the website on its made-up database (`npm run dev:web` with `APP_ENV=local`, `LOCAL_DATA=made-up-database`, at `http://127.0.0.1:3000`, league `lakeside`), and the kept browser tests (`node scripts/run-web-browser-tests.mjs <name>`), which score made-up games in a real browser at phone size.

What was done, line by line, and what was found:

1. **The day before.** The health check answered `200` with `"status":"ok"` and its database `"ok"`; the league's home answered `200` signed out; Games → Scorekeepers sent a signed-out visitor to sign in. Each game's scorekeeper, named and taken off: `scorekeepers-test`, 14 checks passed. **Found:** the first draft said "nothing is released on a game day or the evening before" and named the release page for it; neither the page nor the rules say that: the rule is "never around a game" (CLAUDE.md). Mended above.
2. **Before the first game.** The watch line of `what-is-watched.md` is copied as it stands; only its health-check part can be done today. **Found:** with no dashboard or phone alert, the watch had no way to notice anything between games; the line "the health check, opened by hand every half hour" was added.
3. **During the games.** A made-up game scored while two signed-out screens watched its live page (`live-game-test`, 48 checks: a play on both screens within 2 seconds); the network cut, a reload, plays kept on the device and sent when it came back, and another device taking the game (`tracker-offline-test`, 17 checks); **Take over scoring** asked and done (`takeover-question-test`, 30 checks).
4. **After the last game.** Each change listed in League settings → Activity: `activity-log-test`, 29 checks passed. Reopening a finished game to correct it was not walked for this drill (it has kept browser tests of its own steps).
5. **The rehearsal game.** Its bad Wi-Fi line was rehearsed in a browser on this computer, at phone size, with the connection cut and restored at random moments during a scripted game (`bad-wifi-test`, 18 checks passed). Real phones and tablets, a real Wi-Fi cut and scoring twice are the founder's (T-190): not drilled.

**Not drilled: needs the founder.** The test copy or a real league on Render, the dashboard and phone alerts (they do not exist yet), real phones and tablets, a real Wi-Fi cut, and scoring twice against the Al-Hadi tracker.
