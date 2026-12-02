// Whether every one of these ids is a person of the scope's league (step 2.284): a game's
// plays from the old site name no one of another league.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function peopleAllThere(
  scope: LeagueScope,
  personIds: readonly string[],
): Promise<boolean> {
  const wanted = [...new Set(personIds.map((id) => id.toLowerCase()))];
  if (wanted.length === 0) return true;
  // Bounded: the named ids only (at most the play-by-play's players).
  const rows = await transactionOf(scope)
    .selectFrom('people')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('id', 'in', wanted)
    .execute();
  return rows.length === wanted.length;
}
