// The teams of a game, by id, in the bin or not (a finished game keeps its teams), with
// who may see their players' numbers (S-22).
import type { GamePageTeam } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { rosterVisibilitySql } from './roster-visibility-sql.ts';

export async function listGameTeams(
  scope: LeagueScope,
  teamIds: readonly string[],
): Promise<GamePageTeam[]> {
  if (teamIds.length === 0) return [];
  const rows = await transactionOf(scope)
    .selectFrom('teams')
    .select([
      'id',
      'name',
      'slug',
      'color',
      'stats_visibility',
      rosterVisibilitySql(scope.leagueId).as('roster_visibility'),
      'deleted_at',
    ])
    .where('league_id', '=', scope.leagueId)
    .where('id', 'in', [...teamIds])
    .orderBy('id')
    .execute();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    ...(row.deleted_at === null ? {} : { binned: true as const }),
    color: row.color,
    statsVisibility: row.stats_visibility,
    rosterVisibility: row.roster_visibility,
  }));
}
