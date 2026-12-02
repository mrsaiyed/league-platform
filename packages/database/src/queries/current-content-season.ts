// The league's current season when it is not in the bin, in the scope's league (step
// 2.283): the season League settings lists sponsors of.
import type { ContentSeason } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function currentContentSeason(scope: LeagueScope): Promise<ContentSeason | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('seasons')
    .select(['id', 'name'])
    .where('league_id', '=', scope.leagueId)
    .where('is_current', '=', true)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  return row;
}
