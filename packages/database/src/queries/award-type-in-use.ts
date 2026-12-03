// Whether any award not removed, in any of the league's seasons (the bin's too), is of that
// award (step 2.305), in the scope's league: such an award is not removed.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function awardTypeInUse(scope: LeagueScope, awardTypeId: string): Promise<boolean> {
  const row = await transactionOf(scope)
    .selectFrom('awards')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('award_type_id', '=', awardTypeId)
    .where('removed_at', 'is', null)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}
