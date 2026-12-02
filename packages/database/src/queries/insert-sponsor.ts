// Adds a sponsor an admin typed, last in its season's order, in the scope's league (step
// 2.283): its id, made by the database.
import type { NewSponsor } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function insertSponsor(scope: LeagueScope, sponsor: NewSponsor): Promise<string> {
  const trx = transactionOf(scope);
  const last = await trx
    .selectFrom('sponsors')
    .select((eb) => eb.fn.max<number | null>('sort_order').as('last'))
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', sponsor.seasonId)
    .where('removed_at', 'is', null)
    .executeTakeFirstOrThrow();
  const row = await trx
    .insertInto('sponsors')
    .values({
      league_id: scope.leagueId,
      season_id: sponsor.seasonId,
      division_id: sponsor.divisionId,
      tier: sponsor.tier,
      name: sponsor.name,
      link: sponsor.link,
      sort_order: Math.min(1000, (last.last ?? -1) + 1),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}
