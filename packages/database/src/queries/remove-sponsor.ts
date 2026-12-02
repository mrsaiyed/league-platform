// Marks a sponsor removed at the version read, in the scope's league (step 2.283, T-935):
// the row stays so a second transfer finds it and does not bring it back.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function removeSponsor(
  scope: LeagueScope,
  sponsorId: string,
  version: number,
): Promise<boolean> {
  const row = await transactionOf(scope)
    .updateTable('sponsors')
    .set({ removed_at: new Date() })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', sponsorId)
    .where('version', '=', version)
    .where('removed_at', 'is', null)
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
}
