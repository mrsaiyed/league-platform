// Changes a sponsor's division, tier, name and link at the version read, in the scope's league (step
// 2.283): its new version, or undefined when it changed since or was removed.
import type { SponsorChange } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function updateSponsor(
  scope: LeagueScope,
  sponsorId: string,
  change: SponsorChange,
  version: number,
): Promise<number | undefined> {
  const row = await transactionOf(scope)
    .updateTable('sponsors')
    .set({
      division_id: change.divisionId,
      tier: change.tier,
      name: change.name,
      link: change.link,
    })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', sponsorId)
    .where('version', '=', version)
    .where('removed_at', 'is', null)
    .returning('version')
    .executeTakeFirst();
  return row?.version;
}
