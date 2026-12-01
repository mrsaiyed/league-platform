// The statistics a season keeps, in its order; undefined if the season is not in the
// scope's league or is in the bin or not active or completed (the public reads, like 2.39).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { publicSeasonStatuses } from '../db/shown-statuses.ts';

export async function listSeasonStatKeys(
  scope: LeagueScope,
  seasonId: string,
): Promise<string[] | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('seasons')
    .select('stat_keys')
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', seasonId)
    .where('deleted_at', 'is', null)
    .where('status', 'in', publicSeasonStatuses)
    .executeTakeFirst();
  return row === undefined ? undefined : row.stat_keys.filter((key): key is string => key !== null);
}
