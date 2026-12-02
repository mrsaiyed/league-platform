// Clears an award's kept note in the scope's league (step 2.282, fix 1): true when a note
// was there and is now gone; false for an award not there, of another league, or with none.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function clearAwardNote(scope: LeagueScope, awardId: string): Promise<boolean> {
  const row = await transactionOf(scope)
    .updateTable('awards')
    .set({ note: null })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', awardId)
    .where('note', 'is not', null)
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
}
