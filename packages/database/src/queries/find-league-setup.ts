// The league's set-up (step 2.269, 0047): when it was finished or skipped, the kind of
// league last applied and about how many teams it plans for. Undefined if the league is in
// the bin or out of sight. A kind the column holds but this code does not know reads as none.
import { isLeagueType } from '@srleagues/contracts';
import type { LeagueSetup } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findLeagueSetup(scope: LeagueScope): Promise<LeagueSetup | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('leagues')
    .select(['set_up_at', 'league_type', 'planned_team_count'])
    .where('id', '=', scope.leagueId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  if (row === undefined) return undefined;
  return {
    setUpAt: row.set_up_at === null ? null : new Date(row.set_up_at).toISOString(),
    type: isLeagueType(row.league_type) ? row.league_type : null,
    plannedTeamCount: row.planned_team_count,
  };
}
