// Whether a season is the scope's league's and not in the bin (step 2.282).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function seasonNotBinned(scope: LeagueScope, seasonId: string): Promise<boolean> {
  const row = await transactionOf(scope)
    .selectFrom('seasons')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', seasonId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  return row !== undefined;
}
