// Brings a season's standings adjustment in the scope's league back from the bin
// (`deleted_at` cleared, A-5, step 2.91), and the other half of its pair with it
// (T-307), so the two halves never exist apart. The ids brought back; none if it is not
// there or not in the bin.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function restoreStandingsAdjustment(
  scope: LeagueScope,
  seasonId: string,
  adjustmentId: string,
): Promise<readonly string[]> {
  const rows = await transactionOf(scope)
    .updateTable('standings_adjustments')
    .set({ deleted_at: null })
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('deleted_at', 'is not', null)
    .where((eb) =>
      eb.or([
        eb('id', '=', adjustmentId),
        eb('paired_with', '=', adjustmentId),
        eb(
          'id',
          '=',
          eb
            .selectFrom('standings_adjustments as one')
            .select('one.paired_with')
            .where('one.league_id', '=', scope.leagueId)
            .where('one.id', '=', adjustmentId)
            .where('one.deleted_at', 'is not', null),
        ),
      ]),
    )
    .returning('id')
    .execute();
  // Only when the one asked for came back: a pair's other half alone is not this restore.
  return rows.some((row) => row.id === adjustmentId) ? rows.map((row) => row.id).sort() : [];
}
