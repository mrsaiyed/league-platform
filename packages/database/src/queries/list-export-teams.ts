// The scope's league's teams for its export (step 2.132): not in the bin, of seasons not in
// the bin, by season then name.
import type { ExportRowOf } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listExportTeams(scope: LeagueScope): Promise<ExportRowOf<'teams'>[]> {
  // Bounded: an export is the whole league by design (the admin's own copy), built in the worker, never while a person waits.
  const rows = await transactionOf(scope)
    .selectFrom('teams as t')
    .innerJoin('seasons as s', (j) =>
      j.onRef('s.id', '=', 't.season_id').on('s.league_id', '=', scope.leagueId),
    )
    .leftJoin('divisions as d', (j) =>
      j.onRef('d.id', '=', 't.division_id').on('d.league_id', '=', scope.leagueId),
    )
    .select([
      't.id',
      's.name as season',
      'd.name as division',
      't.name',
      't.slug',
      't.color',
      't.left_at',
    ])
    .where('t.league_id', '=', scope.leagueId)
    .where('t.deleted_at', 'is', null)
    .where('s.deleted_at', 'is', null)
    .orderBy('s.id')
    .orderBy('t.name')
    .orderBy('t.id')
    .execute();
  return rows.map((r) => ({
    team_id: r.id,
    season: r.season,
    division: r.division,
    name: r.name,
    short_name: r.slug,
    colour: r.color,
    left_at: r.left_at?.toISOString() ?? null,
  }));
}
