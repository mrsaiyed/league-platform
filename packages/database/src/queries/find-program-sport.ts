// A program's sport (step 2.290): its key and, for "Another sport", the name the owner
// typed; undefined for a program not of the scope's league or in the bin.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findProgramSport(
  scope: LeagueScope,
  programId: string,
): Promise<{ key: string; name: string | null } | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('programs')
    .select(['sport_key', 'sport_name'])
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', programId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  return row === undefined ? undefined : { key: row.sport_key, name: row.sport_name };
}
