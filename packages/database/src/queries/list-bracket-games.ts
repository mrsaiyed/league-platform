// The season's games with these ids that are not in the bin, in the scope's league, as a
// bracket reads them: status, teams and score (step 2.304, S-303).
import type { BracketGame } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listBracketGames(
  scope: LeagueScope,
  seasonId: string,
  gameIds: readonly string[],
): Promise<readonly BracketGame[]> {
  if (gameIds.length === 0) return [];
  // Bounded: the ids given (a bracket's games, at most 63).
  const rows = await transactionOf(scope)
    .selectFrom('games')
    .select(['id', 'status', 'home_team_id', 'away_team_id', 'home_score', 'away_score'])
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('id', 'in', [...gameIds])
    .where('deleted_at', 'is', null)
    .orderBy('id')
    .execute();
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    homeTeamId: r.home_team_id,
    awayTeamId: r.away_team_id,
    homeScore: r.home_score,
    awayScore: r.away_score,
  }));
}
