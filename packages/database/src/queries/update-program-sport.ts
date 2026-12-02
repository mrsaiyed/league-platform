// Sets a program's sport (step 2.290): the key of the sports list and, for "Another
// sport", the name the owner typed (null for every other sport).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function updateProgramSport(
  scope: LeagueScope,
  programId: string,
  sport: { readonly key: string; readonly name: string | null },
): Promise<void> {
  await transactionOf(scope)
    .updateTable('programs')
    .set({ sport_key: sport.key, sport_name: sport.name })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', programId)
    .where('deleted_at', 'is', null)
    .execute();
}
