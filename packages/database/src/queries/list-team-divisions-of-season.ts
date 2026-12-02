// These teams of the season in the scope's league, not in the bin, each with its division:
// what the schedule generator keeps for a request (step 2.74 part 2), never the request's.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listTeamDivisionsOfSeason(
  scope: LeagueScope,
  seasonId: string,
  teamIds: readonly string[],
): Promise<readonly { readonly id: string; readonly divisionId: string | null }[]> {
  if (teamIds.length === 0) return [];
  // Bounded: one season's teams.
  const rows = await transactionOf(scope)
    .selectFrom('teams')
    .select(['id', 'division_id'])
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('deleted_at', 'is', null)
    .where('id', 'in', [...teamIds])
    .execute();
  return rows.map((row) => ({ id: row.id, divisionId: row.division_id }));
}
