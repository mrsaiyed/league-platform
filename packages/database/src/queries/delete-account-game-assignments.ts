import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

// Takes an account off every game of the scope's league it was assigned to score (R-17,
// T-716: leaving a league): the rows go (0009: "removing the assignment removes the row").
// What it scored stays. The games of `keepPrograms` (a game's program is its season's)
// stay as they are (S-271: removing access ends only what the person can no longer
// score). How many went.

export async function deleteAccountGameAssignments(
  scope: LeagueScope,
  accountId: string,
  keepPrograms: readonly string[] = [],
): Promise<number> {
  let query = transactionOf(scope)
    .deleteFrom('game_assignments')
    .where('league_id', '=', scope.leagueId)
    .where('account_id', '=', accountId);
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
