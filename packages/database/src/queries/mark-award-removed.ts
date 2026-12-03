// Marks an award given removed at the version read (step 2.305), in the scope's league:
// false when it changed since or is gone. Never deleted (0064).
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function markAwardRemoved(
  scope: LeagueScope,
  awardId: string,
  version: number,
): Promise<boolean> {
  const row = await transactionOf(scope)
    .updateTable('awards')
    .set({ removed_at: sql<Date>`now()` })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', awardId)
    .where('version', '=', version)
    .where('removed_at', 'is', null)
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
}
