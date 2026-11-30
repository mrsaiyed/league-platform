// The league's own words (step 2.139, U-4), read from `leagues.wording` through the one
// reader in packages/contracts, which keeps only words that passed the save's checks.
// Undefined if the league is in the bin or out of sight.
import { readWording, type LeagueWording } from '@srleagues/contracts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findLeagueWording(scope: LeagueScope): Promise<LeagueWording | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('leagues')
    .select(['wording'])
    .where('id', '=', scope.leagueId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  return row === undefined ? undefined : readWording(row.wording);
}
