// A team's logo in the scope's league, or the league's own when `teamId` is null, without
// its file (step 2.274, 0046). Undefined if none is kept. A sponsor's logo (0065) is
// neither: the league's own is the row with no team and no sponsor.
import type { LogoRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findLogo(
  scope: LeagueScope,
  teamId: string | null,
): Promise<LogoRecord | undefined> {
  let query = transactionOf(scope)
    .selectFrom('logos')
    .select(['id', 'team_id', 'width', 'height'])
    .where('league_id', '=', scope.leagueId);
  query =
    teamId === null
      ? query.where('team_id', 'is', null).where('sponsor_id', 'is', null)
      : query.where('team_id', '=', teamId);
  const row = await query.limit(1).executeTakeFirst();
  return row === undefined
    ? undefined
    : { id: row.id, teamId: row.team_id, width: row.width, height: row.height };
}
