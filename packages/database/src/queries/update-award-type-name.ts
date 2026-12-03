// Renames an award the league gives at the version read, in the scope's league (step
// 2.282): its new version, or undefined when it changed since.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function updateAwardTypeName(
  scope: LeagueScope,
  awardTypeId: string,
  name: string,
  version: number,
): Promise<number | undefined> {
  const row = await transactionOf(scope)
    .updateTable('award_types')
    .set({ name })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', awardTypeId)
    .where('version', '=', version)
    .where('removed_at', 'is', null)
    .returning('version')
    .executeTakeFirst();
  return row?.version;
}
