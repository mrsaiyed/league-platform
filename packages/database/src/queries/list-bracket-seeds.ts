// A season's teams in the standings' seed order, in the scope's league (step 2.304,
// S-303): by seed, then place, then id, so with divisions each division's first seeds
// come first. The standings count the regular season only (S-298).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listBracketSeeds(
  scope: LeagueScope,
  seasonId: string,
): Promise<readonly string[]> {
  // Bounded: one season's standings rows, one per team.
  const rows = await transactionOf(scope)
    .selectFrom('standings_rows')
    .select('team_id')
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .orderBy('seed')
    .orderBy('rank')
    .orderBy('team_id')
    .execute();
  return rows.map((r) => r.team_id);
}
