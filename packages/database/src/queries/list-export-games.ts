// The scope's league's games for its export (step 2.132): not in the bin, of seasons not in
// the bin, by start time (UTC, ISO 8601), games with no time last.
import type { ExportRowOf } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listExportGames(scope: LeagueScope): Promise<ExportRowOf<'games'>[]> {
  // Bounded: an export is the whole league by design (the admin's own copy), built in the worker, never while a person waits.
  const rows = await transactionOf(scope)
    .selectFrom('games as g')
    .innerJoin('seasons as s', (j) =>
      j.onRef('s.id', '=', 'g.season_id').on('s.league_id', '=', scope.leagueId),
    )
    .innerJoin('teams as h', (j) =>
      j.onRef('h.id', '=', 'g.home_team_id').on('h.league_id', '=', scope.leagueId),
    )
    .innerJoin('teams as a', (j) =>
      j.onRef('a.id', '=', 'g.away_team_id').on('a.league_id', '=', scope.leagueId),
    )
    .leftJoin('venues as v', (j) =>
      j.onRef('v.id', '=', 'g.venue_id').on('v.league_id', '=', scope.leagueId),
    )
    .select([
      'g.id',
      's.name as season',
      'g.game_number',
      'g.starts_at',
      'h.id as home_team_id',
      'h.name as home_team',
      'a.id as away_team_id',
      'a.name as away_team',
      'v.name as venue',
      'g.status',
      'g.home_score',
      'g.away_score',
      'g.overtime_periods',
    ])
    .where('g.league_id', '=', scope.leagueId)
    .where('g.deleted_at', 'is', null)
    .where('s.deleted_at', 'is', null)
    // S-144: a game against a team in the bin is left out, as the team is.
    .where('h.deleted_at', 'is', null)
    .where('a.deleted_at', 'is', null)
    .orderBy(sql`g.starts_at nulls last`)
    .orderBy('g.id')
    .execute();
  return rows.map(({ id, starts_at, ...rest }) => ({
    game_id: id,
    starts_at: starts_at?.toISOString() ?? null,
    ...rest,
  }));
}
