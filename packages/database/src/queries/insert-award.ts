// Adds an award given, in the scope's league (step 2.282). One already there with that id
// is left as it is: false.
import type { NewAward } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function insertAward(scope: LeagueScope, award: NewAward): Promise<boolean> {
  const row = await transactionOf(scope)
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
  return row !== undefined;
}
