// A logo's PNG by its id, in the scope's league only (step 2.274, 0046), for the logo's
// address. Another league's logo is no row: the query names the scope's league and the
// row fence (0046) agrees.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findLogoFile(
  scope: LeagueScope,
  logoId: string,
): Promise<Uint8Array | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('logos')
    .select(['png'])
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', logoId)
    .executeTakeFirst();
  return row === undefined ? undefined : new Uint8Array(row.png);
}
