import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

// Gives up every scoring lease an account holds in the scope's league (R-17, T-716:
// leaving a league): its sessions not already lost go, as ending a session does (T-116,
// 0010), so another scorer can take the game over at once and the session's id matches
// nothing from then on. What was scored stays. The games of `keepPrograms` (a game's
// program is its season's) keep their leases (S-271). How many went.

export async function deleteAccountScoringSessions(
  scope: LeagueScope,
  accountId: string,
  keepPrograms: readonly string[] = [],
): Promise<number> {
  let query = transactionOf(scope)
    .deleteFrom('scoring_sessions')
    .where('league_id', '=', scope.leagueId)
    .where('account_id', '=', accountId)
    .where('lost_at', 'is', null);
  if (keepPrograms.length > 0) {
    // The games kept are those whose season is of one of `keepPrograms`. This only keeps
    // rows; the rows it can end are already the league's by the filter above.
    query = query.where('game_id', 'not in', (db) =>
      db
        .selectFrom('games')
        .innerJoin('seasons', 'seasons.id', 'games.season_id')
        .select('games.id')
        .where('seasons.program_id', 'in', [...keepPrograms]),
    );
  }
  const rows = await query.returning('id').execute();
  return rows.length;
}
