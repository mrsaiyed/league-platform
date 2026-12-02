// The scope's league's standings for its export (step 2.132): each table's rows as the
// standings show them, of teams and seasons not in the bin, by season, table and rank.
import type { ExportRowOf } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listExportStandings(scope: LeagueScope): Promise<ExportRowOf<'standings'>[]> {
  // Bounded: an export is the whole league by design (the admin's own copy), built in the worker, never while a person waits.
  const rows = await transactionOf(scope)
    .selectFrom('standings_rows as r')
    .innerJoin('seasons as s', (j) =>
      j.onRef('s.id', '=', 'r.season_id').on('s.league_id', '=', scope.leagueId),
    )
    .innerJoin('teams as t', (j) =>
      j.onRef('t.id', '=', 'r.team_id').on('t.league_id', '=', scope.leagueId),
    )
    .leftJoin('divisions as d', (j) =>
      j.onRef('d.id', '=', 'r.division_id').on('d.league_id', '=', scope.leagueId),
    )
    .select([
      's.name as season',
      'd.name as division',
      't.id as team_id',
      't.name as team',
      'r.rank',
      'r.games_played',
      'r.wins',
      'r.losses',
      'r.ties',
      'r.points_for',
      'r.points_against',
      'r.standings_points',
      'r.streak_result',
      'r.streak_length',
    ])
    .where('r.league_id', '=', scope.leagueId)
    .where('s.deleted_at', 'is', null)
    .where('t.deleted_at', 'is', null)
    .orderBy('s.id')
    .orderBy('r.division_id')
    .orderBy('r.rank')
    .orderBy('r.id')
    .execute();
  return rows.map(({ streak_result, streak_length, ...rest }) => ({
    ...rest,
    streak:
      streak_result === null || streak_length === null ? null : `${streak_result}${streak_length}`,
  }));
}
