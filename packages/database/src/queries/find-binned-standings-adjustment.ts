// A standings adjustment of the scope's league that is in the bin (`deleted_at` set),
// either half of a pair: its season and the game an overturn rules on. Undefined if it
// is not there or not in the bin (step 2.91).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findBinnedStandingsAdjustment(
  scope: LeagueScope,
  adjustmentId: string,
): Promise<{ readonly seasonId: string; readonly gameId: string | null } | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('standings_adjustments')
    .select(['season_id', 'game_id'])
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', adjustmentId)
    .where('deleted_at', 'is not', null)
    .executeTakeFirst();
  return row === undefined ? undefined : { seasonId: row.season_id, gameId: row.game_id };
}
