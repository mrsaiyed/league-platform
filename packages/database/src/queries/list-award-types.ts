// Every award the league gives, by its order, in the scope's league (step 2.282).
import type { AwardTypeRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listAwardTypes(scope: LeagueScope): Promise<readonly AwardTypeRecord[]> {
  // Bounded: the awards one league gives, a handful.
  const rows = await transactionOf(scope)
    .selectFrom('award_types')
    .select(['id', 'name', 'source_key', 'sort_order', 'cadence', 'version'])
    .where('league_id', '=', scope.leagueId)
    .where('removed_at', 'is', null)
    .orderBy('sort_order')
    .orderBy('name')
    .orderBy('id')
    .execute();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    sourceKey: row.source_key,
    sortOrder: row.sort_order,
    cadence: row.cadence === 'season' ? 'season' : 'round',
    version: row.version,
  }));
}
