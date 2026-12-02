// A season's decided games (final or forfeit) in the scope's league, not in the bin,
// in id order: what standings and season totals are worked out from (S-9, S-11). A
// game in the season's playoff stage is marked `playoff` (step 2.302, S-298), so the
// standings leave it out; every other game carries no mark.
import type { GameRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { gameSummary, gameSummaryColumns } from './game-summary.ts';
import { decidedGameStatuses } from '../db/shown-statuses.ts';

export async function listDecidedGames(
  scope: LeagueScope,
  seasonId: string,
): Promise<readonly GameRecord[]> {
  // Bounded: one season's decided games, what its standings are built from; every game is needed.
  const rows = await transactionOf(scope)
    .selectFrom('games')
    .innerJoin('stages', (join) =>
      join
        .onRef('stages.league_id', '=', 'games.league_id')
        .onRef('stages.season_id', '=', 'games.season_id')
        .onRef('stages.id', '=', 'games.stage_id'),
    )
    .select(gameSummaryColumns.map((column) => `games.${column}` as const))
    .select('stages.type as stage_type')
    .where('games.league_id', '=', scope.leagueId)
    .where('games.season_id', '=', seasonId)
    .where('games.status', 'in', decidedGameStatuses)
    .where('games.deleted_at', 'is', null)
    .orderBy('games.id')
    .execute();
  return rows.map(({ stage_type, ...row }) =>
    stage_type === 'playoff' ? { ...gameSummary(row), playoff: true } : gameSummary(row),
  );
}
