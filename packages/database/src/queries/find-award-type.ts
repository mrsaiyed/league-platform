// An award the league gives, by id, in the scope's league (step 2.282).
import type { AwardTypeRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findAwardType(
  scope: LeagueScope,
  awardTypeId: string,
): Promise<AwardTypeRecord | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('award_types')
    .select(['id', 'name', 'source_key', 'sort_order', 'version'])
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', awardTypeId)
    .executeTakeFirst();
  return row === undefined
    ? undefined
    : {
        id: row.id,
        name: row.name,
        sourceKey: row.source_key,
        sortOrder: row.sort_order,
        version: row.version,
      };
}
