// Marks a game of the scope's league as one whose day the old site never recorded (S-216,
// step 2.259): set by a source transfer only, through markDayNotRecorded. Cleared by any
// later change of its day (update-published-game.ts).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** True when the game is there (not in the bin) and now carries the mark. */
export async function updateGameDayNotRecorded(
  scope: LeagueScope,
  gameId: string,
): Promise<boolean> {
  const row = await transactionOf(scope)
    .updateTable('games')
    .set({ day_not_recorded: true })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', gameId)
    .where('deleted_at', 'is', null)
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
}
