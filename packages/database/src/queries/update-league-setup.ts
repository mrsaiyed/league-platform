// Changes the league's set-up (step 2.269, 0047): marks it set up (the first time only: a
// second mark keeps the first moment), records the kind of league applied, or keeps about
// how many teams it plans for. The database adds one to the version itself (0002).
import type { LeagueSetupChange } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** The league's new version, or undefined if it is in the bin or out of sight. */
export async function updateLeagueSetup(
  scope: LeagueScope,
  change: LeagueSetupChange,
): Promise<number | undefined> {
  const row = await transactionOf(scope)
    .updateTable('leagues')
    .set({
      ...(change.setUp === true ? { set_up_at: sql<Date>`coalesce(set_up_at, now())` } : {}),
      ...(change.type === undefined ? {} : { league_type: change.type }),
      ...(change.plannedTeamCount === undefined
        ? {}
        : { planned_team_count: change.plannedTeamCount }),
    })
    .where('id', '=', scope.leagueId)
    .where('deleted_at', 'is', null)
    .returning('version')
    .executeTakeFirst();
  return row?.version;
}
