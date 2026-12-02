// Every game of a season's round in the scope's league, in the bin or not, in id order,
// with whether it is in the season's playoff stage (step 2.302, S-298). Undefined when
// the round is not of this season (or not of this league).
import type { RoundGame } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listRoundGames(
  scope: LeagueScope,
  seasonId: string,
  roundId: string,
): Promise<readonly RoundGame[] | undefined> {
  const trx = transactionOf(scope);
  const round = await trx
    .selectFrom('rounds')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('id', '=', roundId)
    .executeTakeFirst();
  if (round === undefined) return undefined;
  // Bounded: one round's games, a handful; every one moves with the round.
  const rows = await trx
    .selectFrom('games')
    .innerJoin('stages', (join) =>
      join
        .onRef('stages.league_id', '=', 'games.league_id')
        .onRef('stages.season_id', '=', 'games.season_id')
        .onRef('stages.id', '=', 'games.stage_id'),
    )
    .select([
      'games.id',
      'games.status',
      'games.home_score',
      'games.away_score',
      'stages.type as stage_type',
    ])
    .where('games.league_id', '=', scope.leagueId)
    .where('games.season_id', '=', seasonId)
    .where('games.round_id', '=', roundId)
    .orderBy('games.id')
    .execute();
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    homeScore: row.home_score,
    awayScore: row.away_score,
    playoff: row.stage_type === 'playoff',
  }));
}
