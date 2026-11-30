// Removes a team's logo in the scope's league, or the league's own when `teamId` is null
// (step 2.274, 0046); whether one was kept.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function removeLogo(scope: LeagueScope, teamId: string | null): Promise<boolean> {
  let query = transactionOf(scope).deleteFrom('logos').where('league_id', '=', scope.leagueId);
  query =
    teamId === null ? query.where('team_id', 'is', null) : query.where('team_id', '=', teamId);
  const rows = await query.returning('id').execute();
  return rows.length > 0;
}
