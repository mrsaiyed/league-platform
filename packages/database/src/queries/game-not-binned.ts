// Whether a game is the scope's league's and not in the bin (step 2.284).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function gameNotBinned(scope: LeagueScope, gameId: string): Promise<boolean> {
  const row = await transactionOf(scope)
    .selectFrom('games')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', gameId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  return row !== undefined;
}
