// Adds an award the league gives, made here by its admin (step 2.305): no source key, an id
// of the database's own, last in the league's order (the order's bound kept).
import type { AwardCadence } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function addAwardType(
  scope: LeagueScope,
  type: { readonly name: string; readonly cadence: AwardCadence },
): Promise<string> {
  const trx = transactionOf(scope);
  const last = await trx
    .selectFrom('award_types')
    .select(sql<number | null>`max(sort_order)`.as('last'))
    .where('league_id', '=', scope.leagueId)
    .executeTakeFirst();
  const row = await trx
    .insertInto('award_types')
    .values({
      league_id: scope.leagueId,
      name: type.name,
      cadence: type.cadence,
      sort_order: Math.min(1000, (last?.last ?? -1) + 1),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}
