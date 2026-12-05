// Adds an award the league gives, in the scope's league (step 2.282). One already there
// with that id is left as it is (an admin's rename stands): false. Its id is the one worked
// out from the scope's league and its source key (T-608, T-921), so two leagues never share
// one; any other id is refused, and so is a clash with a row this league cannot see, with
// the same error, so the answer never tells that an id exists in another league.
import { sourceTransferId, type NewAwardType } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

const notOurs = (): Error => new Error('An award type id this league may not use.');

export async function insertAwardType(scope: LeagueScope, type: NewAwardType): Promise<boolean> {
  // Hand-made award types wait for stage 3: until then every type comes from a source key.
  if (type.sourceKey === null) throw notOurs();
  if (type.id !== (await sourceTransferId(scope.leagueId, 'award-type', type.sourceKey))) {
    throw notOurs();
  }
  const trx = transactionOf(scope);
  const row = await trx
    .insertInto('award_types')
    .values({
      id: type.id,
      league_id: scope.leagueId,
      name: type.name,
      source_key: type.sourceKey,
      sort_order: type.sortOrder,
      cadence: type.cadence,
    })
    .onConflict((oc) => oc.column('id').doNothing())
    .returning('id')
    .executeTakeFirst();
  if (row !== undefined) return true;
  const ours = await trx
    .selectFrom('award_types')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', type.id)
    .executeTakeFirst();
  if (ours === undefined) throw notOurs();
  return false;
}
