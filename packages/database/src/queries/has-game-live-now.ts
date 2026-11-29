// Whether a game of the scope's league is being scored right now (status `live`, not in the
// bin), for the owner's Delete this league page (step 2.133): deleting stops it.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function hasGameLiveNow(scope: LeagueScope): Promise<boolean> {
  const row = await transactionOf(scope)
    .selectFrom('games')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('status', '=', 'live')
    .where('deleted_at', 'is', null)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}
