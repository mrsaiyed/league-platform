// Removes a sponsor's logo in the scope's league (step 2.323, 0065); whether one was kept.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function removeSponsorLogo(scope: LeagueScope, sponsorId: string): Promise<boolean> {
  const rows = await transactionOf(scope)
    .deleteFrom('logos')
    .where('league_id', '=', scope.leagueId)
    .where('sponsor_id', '=', sponsorId)
    .returning('id')
    .execute();
  return rows.length > 0;
}
