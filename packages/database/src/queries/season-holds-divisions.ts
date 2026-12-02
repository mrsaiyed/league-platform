// Whether every given division is the season's, in the scope's league (step 2.283): a
// sponsor is brought only onto its own season's divisions. Empty answers yes.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function seasonHoldsDivisions(
  scope: LeagueScope,
  seasonId: string,
  divisionIds: readonly string[],
): Promise<boolean> {
  const ids = [...new Set(divisionIds)];
  if (ids.length === 0) return true;
  const found = await transactionOf(scope)
    .selectFrom('divisions')
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('id', 'in', ids)
    .executeTakeFirstOrThrow();
  return Number(found.n) === ids.length;
}
