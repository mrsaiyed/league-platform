// The other teams of a team's lineage (T-605), in every season, the bin included (S-259,
// fix 5 of step 2.219): the roster setting belongs to the lineage, so setting it on one
// team sets it on all of these, and each is checked at its own program first. Ordered by
// id; empty for a team not in the scope's league or a lineage of one team.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findLineageTeamIds(
  scope: LeagueScope,
  teamId: string,
): Promise<readonly string[]> {
  // Bounded: one team's lineage, a team per season of one league.
  const rows = await transactionOf(scope)
    .selectFrom('teams as lineage_team')
    // Each side keeps its own league filter below (each is caught by its own case).
    .innerJoin('teams as own_team', 'own_team.lineage_id', 'lineage_team.lineage_id')
    .select('lineage_team.id')
    .where('lineage_team.league_id', '=', scope.leagueId)
    .where('own_team.league_id', '=', scope.leagueId)
    .where('own_team.id', '=', teamId)
    .where('lineage_team.id', '<>', teamId)
    .orderBy('lineage_team.id')
    .execute();
  return rows.map((row) => row.id);
}
