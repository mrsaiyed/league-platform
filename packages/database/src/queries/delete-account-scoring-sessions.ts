import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

// Gives up every scoring lease an account holds in the scope's league (R-17, T-716:
// leaving a league): its sessions not already lost go, as ending a session does (T-116,
// 0010), so another scorer can take the game over at once and the session's id matches
// nothing from then on. What was scored stays. How many went.

export async function deleteAccountScoringSessions(
  scope: LeagueScope,
  accountId: string,
): Promise<number> {
  const rows = await transactionOf(scope)
    .deleteFrom('scoring_sessions')
    .where('league_id', '=', scope.leagueId)
    .where('account_id', '=', accountId)
    .where('lost_at', 'is', null)
    .returning('id')
    .execute();
  return rows.length;
}
