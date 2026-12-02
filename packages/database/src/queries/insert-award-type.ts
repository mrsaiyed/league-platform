// Adds an award the league gives, in the scope's league (step 2.282). One already there
// with that id is left as it is (an admin's rename stands): false.
import type { NewAwardType } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function insertAwardType(scope: LeagueScope, type: NewAwardType): Promise<boolean> {
  const row = await transactionOf(scope)
    .insertInto('award_types')
    .values({
      id: type.id,
      league_id: scope.leagueId,
      name: type.name,
      source_key: type.sourceKey,
      sort_order: type.sortOrder,
    })
    .onConflict((oc) => oc.column('id').doNothing())
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
}
