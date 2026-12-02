// The scope's league's roster entries for its export (step 2.132): of teams, seasons and
// people not in the bin, by season, team, then the roster's own order.
import type { ExportRowOf } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listExportRosters(scope: LeagueScope): Promise<ExportRowOf<'rosters'>[]> {
  // Bounded: an export is the whole league by design (the admin's own copy), built in the worker, never while a person waits.
  const rows = await transactionOf(scope)
    .selectFrom('roster_entries as r')
    .innerJoin('teams as t', (j) =>
      j.onRef('t.id', '=', 'r.team_id').on('t.league_id', '=', scope.leagueId),
    )
    .innerJoin('seasons as s', (j) =>
      j.onRef('s.id', '=', 't.season_id').on('s.league_id', '=', scope.leagueId),
    )
    .innerJoin('people as p', (j) =>
      j.onRef('p.id', '=', 'r.person_id').on('p.league_id', '=', scope.leagueId),
    )
    .select([
      't.id as team_id',
      't.name as team',
      's.name as season',
      'p.id as person_id',
      'p.first_name',
      'p.last_name',
      'r.jersey_number',
      'r.role',
      'r.joined_on',
      'r.left_on',
    ])
    .where('r.league_id', '=', scope.leagueId)
    .where('t.deleted_at', 'is', null)
    .where('s.deleted_at', 'is', null)
    .where('p.deleted_at', 'is', null)
    .where('p.merged_into_id', 'is', null)
    .orderBy('s.id')
    .orderBy('t.name')
    .orderBy('r.sort')
    .orderBy('r.id')
    .execute();
  return rows.map((r) => ({ ...r }));
}
