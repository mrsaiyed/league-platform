// The roster setting (S-259) of a team's lineage (T-605): 'staff' when any team of the
// lineage, in any season, the bin included, says so, else 'shown', as the public site
// follows it (roster-visibility-sql.ts). A team continued from any row of the lineage
// starts with it (T-892), and a team restored from the bin is made to agree with it
// (fixes 3 and 5 of step 2.219). Undefined if the team is not in the scope's league.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { lineageRosterVisibilitySql } from './roster-visibility-sql.ts';

export async function findLineageRosterVisibility(
  scope: LeagueScope,
  teamId: string,
): Promise<string | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('teams')
    .select(lineageRosterVisibilitySql(scope.leagueId).as('roster_visibility'))
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', teamId)
    .executeTakeFirst();
  return row?.roster_visibility;
}
