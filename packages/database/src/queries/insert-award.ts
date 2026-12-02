// Adds an award given, in the scope's league (step 2.282). One already there with that id
// is left as it is: false. Its id is the one worked out from the scope's league and its
// source key (T-608, T-921), so two leagues never share one; any other id is refused, and
// so is a clash with a row this league cannot see, with the same error, so the answer
// never tells that an id exists in another league.
import { sourceTransferId, type NewAward } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

const notOurs = (): Error => new Error('An award id this league may not use.');

export async function insertAward(scope: LeagueScope, award: NewAward): Promise<boolean> {
  if (award.id !== (await sourceTransferId(scope.leagueId, 'award', award.sourceKey))) {
    throw notOurs();
  }
  const trx = transactionOf(scope);
  const row = await trx
    .insertInto('awards')
    .values({
      id: award.id,
      league_id: scope.leagueId,
      season_id: award.seasonId,
      round_id: award.roundId,
      award_type_id: award.awardTypeId,
      person_id: award.personId,
      team_id: award.teamId,
      note: award.note,
      sort_order: award.sortOrder,
    })
    .onConflict((oc) => oc.column('id').doNothing())
    .returning('id')
    .executeTakeFirst();
  if (row !== undefined) return true;
  const ours = await trx
    .selectFrom('awards')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', award.id)
    .executeTakeFirst();
  if (ours === undefined) throw notOurs();
  return false;
}
