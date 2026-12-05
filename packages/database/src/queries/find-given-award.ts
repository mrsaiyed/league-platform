// One award given, not removed, by id, in the scope's league (step 2.305).
import type { GivenAwardRecord } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { givenAwardOf, givenAwards } from './given-award-select.ts';

export async function findGivenAward(
  scope: LeagueScope,
  awardId: string,
): Promise<GivenAwardRecord | undefined> {
  const row = await givenAwards(scope).where('awards.id', '=', awardId).executeTakeFirst();
  return row === undefined ? undefined : givenAwardOf(row);
}
