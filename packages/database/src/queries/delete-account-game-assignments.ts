import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

// Takes an account off every game of the scope's league it was assigned to score (R-17,
// T-716: leaving a league): the rows go (0009: "removing the assignment removes the row").
// What it scored stays. How many went.

export async function deleteAccountGameAssignments(
  scope: LeagueScope,
  accountId: string,
): Promise<number> {
  const rows = await transactionOf(scope)
    .deleteFrom('game_assignments')
    .where('league_id', '=', scope.leagueId)
    .where('account_id', '=', accountId)
    .returning('id')
    .execute();
  return rows.length;
}
