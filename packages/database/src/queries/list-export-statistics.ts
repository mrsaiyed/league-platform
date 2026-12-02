// The scope's league's players' lines for its export (step 2.132): each player's line of
// each game not in the bin, with the game's statistics by key, of people not in the bin.
import type { ExportCell, ExportStatisticRow } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

const cellOf = (value: unknown): ExportCell =>
  typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean'
    ? value
    : value === null || value === undefined
      ? null
      : JSON.stringify(value);

export async function listExportStatistics(scope: LeagueScope): Promise<ExportStatisticRow[]> {
  // Bounded: an export is the whole league by design (the admin's own copy), built in the worker, never while a person waits.
  const rows = await transactionOf(scope)
    .selectFrom('player_game_stats as x')
    .innerJoin('games as g', (j) =>
      j.onRef('g.id', '=', 'x.game_id').on('g.league_id', '=', scope.leagueId),
    )
    .innerJoin('seasons as s', (j) =>
      j.onRef('s.id', '=', 'g.season_id').on('s.league_id', '=', scope.leagueId),
    )
    .innerJoin('teams as t', (j) =>
      j.onRef('t.id', '=', 'x.team_id').on('t.league_id', '=', scope.leagueId),
    )
    .innerJoin('people as p', (j) =>
      j.onRef('p.id', '=', 'x.person_id').on('p.league_id', '=', scope.leagueId),
    )
    .select([
      'x.game_id',
      'x.team_id',
      'x.person_id',
      'p.first_name',
      'p.last_name',
      'x.jersey_number',
      'x.played',
      'x.seconds_played',
      'x.stats',
    ])
    .where('x.league_id', '=', scope.leagueId)
    .where('g.deleted_at', 'is', null)
    // S-144: a season or a team in the bin takes its games' statistics with it.
    .where('s.deleted_at', 'is', null)
    .where('t.deleted_at', 'is', null)
    .where('p.deleted_at', 'is', null)
    .where('p.merged_into_id', 'is', null)
    .orderBy('x.game_id')
    .orderBy('x.team_id')
    .orderBy('x.id')
    .execute();
  return rows.map(({ stats, ...row }) => ({
    row,
    stats:
      stats !== null && typeof stats === 'object' && !Array.isArray(stats)
        ? Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, cellOf(v)]))
        : {},
  }));
}
