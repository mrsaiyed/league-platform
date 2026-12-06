# 111 — The two transfer formats

Date: 2026-12-06. Step 2.82; gathers what steps 2.57, 2.58, 2.78 and 2.79 decided (T-591, T-592, T-254) into one record, as T9 §5 asks. Decided by the lead (technical). T-1021.

## Problem

Stage 2 brings two leagues' past into the platform: the Al-Hadi tracker's games (F-7) and Faraj League's history (P9 §1). Each arrives as files from an outside system, and each transfer runs first on made-up data, then on the test copy, then on real data, by the founder. The two formats were chosen step by step, in four steps' rows of the decision list; no one page said what each file is, who makes it, what reads it and what is never done with it.

## What

- **The Al-Hadi tracker's backup is a closed PGlite data folder** that the tracker's own copy tool writes: `npm run stats:copy -- --from DATABASE_URL --to <folder>` (`apps/live-stats/copy.ts`; record 005). It is the tracker's own tables, unchanged, in the shape the tracker's schema gives them (teams, players, games, recorded actions, box score lines). Nothing new was added to the tracker to make it.
- **It is read from a working copy, never in place.** `readTrackerBackup` (`packages/database/src/transfers/read-tracker-backup.ts`) copies the folder (`--work`, by default `.local/transfer-work`; with `--hosted` the system's temporary folder) and opens the copy, because opening a PGlite folder can write to it. It turns the rows into plain data (`tracker-backup.ts`) and refuses a folder that is not a closed database (a `postmaster.pid`, a control file not saying "shut down") with a plain sentence. It lives in `packages/database` because it reads SQL.
- **Faraj's export is JSON in the source's own shapes** (T-591): the hand-over's single `faraj_data.json` (`{ "tables": { "<table>": [rows] } }`), or a folder holding one `<table>.json` per table as Faraj's own export tool writes it. Only those files are read; the hand-over's README, SQL files and tools are not. A table file may be at most 50 MB and the single file 200 MB (T-592); anything bigger is refused before it is read.
- **It is read by pure code.** `readSourceExport` (`packages/core/src/modules/imports/read-source-export.ts`) takes the files' text and gives plain typed data and a plain-words problem list. It touches no file system; the scripts (`scripts/read-source-export.mjs`, `scripts/transfer-source-export.mjs`) only list and read files. Tables the platform has no place for yet are counted and named as left behind, in the export.
- **Both write only through the product's commands**, as the league's admin (`--as`), never by SQL into the tables (record 030: the transfers are scripts, not an import kind). Both show a plan first and change nothing without `--run` (Al-Hadi) or `--apply` (Faraj). A second run finds what the first made and leaves it alone.
- **Neither file is ever kept by the platform or put in the repository.** It stays on the founder's computer. Tests and drills use made-up files only (T-201): the demo league's made-up backup (`packages/database/src/seed/demo-tracker-backup.ts`) and the made-up exports written by the tests.
- **Proof after the run:** the Al-Hadi runner compares every box score line with the tracker's and stops on a difference (record 050); Faraj's is checked by `npm run check:source-totals` (step 2.80).

## Considered

- **A CSV or our own JSON for the tracker's games.** It would need a new export in the live tracker, which must not change during its season, and a second reader to trust. The tracker's own backup already holds every action, so the games can be replayed through the scoring door and compared line by line.
- **Asking Faraj for a format of ours.** Faraj's export is what its owner's tool already writes; asking for another would put work on someone outside and a second chance of a wrong copy.
- **Reading the backup folder in place.** Cheaper, but opening a PGlite folder can change it, and the backup is the only copy of a real season.

## Revisit if

The tracker's schema changes before its games are transferred; Faraj sends CSV (T-591 says a CSV table file is read only once the lead has seen one); a third league's past is brought in, which would make a general import kind worth building; or an export grows past T-592's limits.
