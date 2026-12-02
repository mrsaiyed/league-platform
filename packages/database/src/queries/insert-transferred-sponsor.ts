// Adds a sponsor a transfer brings, in the scope's league (step 2.283). One already there
// with that id, removed or not, is left as it is: false, so a removed sponsor does not come
// back (T-935). Its id is the one worked out from the scope's league and its source key
// (T-608), so two leagues never share one; any other id is refused, and so is a clash with
// a row this league cannot see, with the same error, so the answer never tells that an id
// exists in another league.
import { sourceTransferId, type NewTransferredSponsor } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

const notOurs = (): Error => new Error('A sponsor id this league may not use.');

export async function insertTransferredSponsor(
  scope: LeagueScope,
  sponsor: NewTransferredSponsor,
): Promise<boolean> {
  if (sponsor.id !== (await sourceTransferId(scope.leagueId, 'sponsor', sponsor.sourceKey))) {
    throw notOurs();
  }
  const trx = transactionOf(scope);
  const row = await trx
    .insertInto('sponsors')
    .values({
      id: sponsor.id,
      league_id: scope.leagueId,
      season_id: sponsor.seasonId,
      division_id: sponsor.divisionId,
      tier: sponsor.tier,
      name: sponsor.name,
      link: null,
      source_key: sponsor.sourceKey,
      sort_order: sponsor.sortOrder,
    })
    .onConflict((oc) => oc.column('id').doNothing())
    .returning('id')
    .executeTakeFirst();
  if (row !== undefined) return true;
  const ours = await trx
    .selectFrom('sponsors')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', sponsor.id)
    .executeTakeFirst();
  if (ours === undefined) throw notOurs();
  return false;
}
