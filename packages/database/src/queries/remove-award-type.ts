// Marks an award the league gives removed at the version read (step 2.305), in the scope's
// league: false when it changed since or is gone. Never deleted (0064).
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function removeAwardType(
  scope: LeagueScope,
  awardTypeId: string,
  version: number,
): Promise<boolean> {
  const row = await transactionOf(scope)
    .updateTable('award_types')
    .set({ removed_at: sql<Date>`now()` })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', awardTypeId)
    .where('version', '=', version)
    .where('removed_at', 'is', null)
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
}
