// The roster setting (S-259) of the newest team of a team's lineage (T-605): the team not
// in the bin, of a season not in the bin, whose season starts last, as the public site
// follows it (roster-visibility-sql.ts). A team continued from any row of the lineage
// starts with it (T-892, fix 3 of step 2.219). Undefined if the team is not in the scope's
// league or its lineage has no team outside the bin.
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
  return row?.roster_visibility ?? undefined;
}
