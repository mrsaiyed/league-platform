// Records the final scores an applied fixtures import carried, for the games that have been
// published since (O-4). Games not yet published stay waiting; a game already decided or
// cancelled, or one the live tracker has recorded plays of (S-46), is left as it is; a tie the rules of the game refuse is left waiting and counted.
// A score for a game postponed since is left waiting and counted apart (step 2.158, S-75).
// Running it again records nothing twice: a score is marked once it is done.
import { z } from 'zod';
import { importInArchivedSeason } from './archived-season.ts';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { recordFinalScoreWithin } from '../games/index.ts';
import { parseCreatedFixtures, type CreatedFixtures } from './import-documents.ts';
import { mayImportInto } from './policy.ts';
import type { ImportScoresTx } from './ports.ts';

export type RecordImportedScoresError = {
  readonly code: 'import-not-found' | 'not-applied' | 'record-unreadable' | 'changed-since-read';
};

export type ImportedScoresRecorded = {
  readonly recorded: number;
  /** Scores whose games are not published yet. */
  readonly waiting: number;
  /** Scores the rules of the game refuse (a tie in a season without ties). */
  readonly refused: number;
  /** Games already decided or cancelled by other means, or scored in the live tracker, left as they are. */
  readonly leftAlone: number;
  /**
   * Scores for games postponed since (step 2.158, S-75): left waiting, and counted apart so
   * the import can say why. A postponed game has no score until it is played on a new date.
   */
  readonly postponed: number;
};

export const recordImportedScores = defineCommand({
  name: 'imports.record_imported_scores',
  permission: 'schedule.import',
  refusedInArchivedSeason: importInArchivedSeason,
  input: z.object({ importId: z.uuid() }),
  allowed: async (context, input, tx: ImportScoresTx) => {
    const found = await tx.imports.find(input.importId);
    // An import's scores are the importer's to record: scoring a game is also needed, but
    // scoring alone (a scorekeeper limited to assigned games) is not enough to record many.
    const seasonId = found?.seasonId ?? null;
    return (
      (await mayImportInto(context, tx, 'schedule.import', seasonId)) &&
      (await mayImportInto(context, tx, 'games.score', seasonId))
    );
  },
  run: async ({
    context,
    input,
    tx,
    emit,
  }): Promise<Result<ImportedScoresRecorded, RecordImportedScoresError>> => {
    const found = await tx.imports.find(input.importId);
    if (found === undefined || found.kind !== 'fixtures' || found.seasonId === null) {
      return fail({ code: 'import-not-found' });
    }
    if (found.status !== 'applied') return fail({ code: 'not-applied' });
    const created = parseCreatedFixtures(found.created);
    if (created === undefined) return fail({ code: 'record-unreadable' });

    let recorded = 0;
    let waiting = 0;
    let refused = 0;
    let leftAlone = 0;
    let postponed = 0;
    const scores: CreatedFixtures['scores'] = [];
    for (const score of created.scores) {
      if (score.recorded) {
        scores.push(score);
        continue;
      }
      const game = await tx.games.find(score.gameId);
      if (game === undefined || game.binned) {
        waiting += 1;
        scores.push(score);
        continue;
      }
      const result = await recordFinalScoreWithin({
        context,
        tx,
        emit,
        gameId: score.gameId,
        homeScore: score.home,
        awayScore: score.away,
        ...(score.overtimePeriods === undefined ? {} : { overtimePeriods: score.overtimePeriods }),
        action: 'imports.record_imported_scores',
      });
      if (result.ok) {
        recorded += 1;
        scores.push({ ...score, recorded: true });
      } else if (result.error.code === 'tie-not-allowed') {
        refused += 1;
        scores.push(score);
      } else if (result.error.code === 'game-postponed') {
        // Not played yet (step 2.158, S-75): the score waits, counted as such.
        postponed += 1;
        scores.push(score);
      } else if (
        result.error.code === 'game-already-decided' ||
        result.error.code === 'game-cancelled' ||
        result.error.code === 'game-is-tracked'
      ) {
        // Decided by hand, cancelled, or being scored in the live tracker since (whose
        // plays decide it, S-46): nothing more for this import to do.
        leftAlone += 1;
        scores.push({ ...score, recorded: true });
      } else {
        // Anything else (the game moved on while this ran, say) stays waiting.
        waiting += 1;
        scores.push(score);
      }
    }
    if (recorded + leftAlone > 0) {
      const saved = await tx.imports.save(
        found.id,
        { status: 'applied', created: { ...created, scores } },
        found.version,
      );
      if (saved === undefined) return fail({ code: 'changed-since-read' });
    }
    return ok({ recorded, waiting, refused, leftAlone, postponed });
  },
});
