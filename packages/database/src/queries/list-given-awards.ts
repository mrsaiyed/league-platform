// A season's awards given, for the admin's screen (step 2.305), in the scope's league: the
// season's own first, then the weeks, each by its award's order.
import type { GivenAwardRecord } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { givenAwardOf, givenAwards } from './given-award-select.ts';

export async function listGivenAwards(
  scope: LeagueScope,
  seasonId: string,
): Promise<readonly GivenAwardRecord[]> {
  // Bounded: one season's awards, a few per week.
  const rows = await givenAwards(scope)
    .where('awards.season_id', '=', seasonId)
    .orderBy('award_types.cadence', 'desc')
    .orderBy('rounds.number')
    .orderBy('award_types.sort_order')
    .orderBy('awards.sort_order')
    .orderBy('awards.id')
    .execute();
  return rows.map(givenAwardOf);
}
