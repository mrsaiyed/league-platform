# Running the Al-Hadi transfer

This brings the games the Al-Hadi tracker recorded into a league here, so they are transferred, not typed in again (F-7). The games go into the demo league, so the real run is step 4 of [Getting the association demo ready](association-demo.md), and that page has every line of it. This page is the transfer on its own: what it needs, how to practise it on your own computer, and what to look at in its report.

> **Drilled on 2026-12-06 on made-up data** (step 2.82, T-165): what was done and found is under [The drill](#the-drill). The test copy and the real run need the founder.

## What it needs

- **The tracker's backup**: the folder `npm run stats:copy -- --from DATABASE_URL --to <folder>` writes ([Getting the association demo ready](association-demo.md), step 4, says how to make it safely). Only in the real run, and only made by you. The format is in [record 111](../architecture/decisions/111-the-two-transfer-formats.md).
- **A league and season whose schedule already holds the games**, with the tracked school's team named as the tracker names it (step 3 of the demo page). The transfer matches each game by the league's game number, or by its day and its two teams.
- **The email of a league admin**: the transfer acts as that account (`--as`).

## Practise it on your own computer

In this project's folder:

```powershell
npm run seed
npx vitest run packages/database/src/transfers/association-demo.test.ts
```

`npm run seed` makes the made-up leagues on this computer (`.local/seed-db`). One of them, Larkvale (`larkvale`), is the demo league's shape: its tracked school's ten games come in through this same transfer, from a made-up backup (`packages/database/src/seed/demo-tracker-backup.ts`), with the other teams' players. It ends with `Loaded: Larkvale Charter Athletic Association (larkvale)`. The second line runs the whole demo chain, the transfer included, on a made-up association and should end with "2 passed".

There is no command yet that writes a made-up backup into a folder of your own (see "What does not work yet" on the demo page), so the transfer's own command is practised on a backup folder only by the lead, as under The drill.

## The two commands

Always a dry run first. It changes nothing:

```powershell
npm run transfer:tracker -- --backup <folder> --league <short name> --season <season> --as <admin email>
npm run transfer:tracker -- --backup <folder> --league <short name> --season <season> --as <admin email> --run
```

On the test copy and the real database add `--hosted`, in the sitting's window, exactly as the demo page says. `--with-opponents` also makes people of the other teams' players the games name; without it each game's other side comes in as that team's totals.

## Reading the report

- The dry run ends with a line like "10 games to transfer, 0 already here, 0 not transferred, 0 games with a problem." Only go on with `--run` when the last number is 0.
- After `--run` every box score line is compared with the tracker's, and the transfer stops on any difference, saying which game and which player.
- Then each game's totals for both teams, as the game's page shows them in its Total row, are compared with the tracker's. This checks the other team too, even when it came in only as a team. On any difference the transfer stops, saying which game, which team and which numbers differ. The game stays as it was loaded: tell the lead before running again.
- **A second run** says "Already here" for each game and sends nothing. Give it the same `--with-opponents` choice as the first run: a second run without it, after a first run with it, lists each opponent's line as "Someone the tracker does not have". That is the comparison, not a fault, and nothing is changed.

## The drill

**Drilled on 2026-12-06 on made-up data** (step 2.82), on this computer, by a builder session, on a PGlite database in the lane's folder. Nothing real was opened.

1. `npm run seed` into an empty `.local/seed-db`: Larkvale loaded in 17 seconds, its ten tracked games brought in through the transfer.
2. The made-up backup the seed uses was written out to a folder of its own (with a helper kept outside the repository, from `packages/database/src/seed/demo-tracker-backup.ts`), then `npm run transfer:tracker` was run on it: the dry run said "0 games to transfer, 10 already here, 0 not transferred, 0 games with a problem."; `--run` without `--with-opponents` listed a "Someone the tracker does not have" line for the opponents' players and changed nothing; `--run --with-opponents` said "Already here" for all ten, with no difference.
3. `npx vitest run packages/database/src/transfers/association-demo.test.ts`: 2 passed (the first run of the transfer into an empty season, and the names rule for under-18s).

Not drilled: needs the founder. Making the real backup with `npm run stats:copy` (it reads the live tracker), the `--hosted` runs on the test copy and the real database, and a first run of the command itself into an empty season from a folder (only the test above does a first run). The founder's real run is the proof on real data, and is a line of the stage report's checklist.
