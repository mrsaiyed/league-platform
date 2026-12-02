// Saves the roster setting (S-259) on every team of a team's lineage (T-605), the team
// itself included, in every season, the bin included (fix 5 of step 2.219): one value for
// the whole lineage. Only rows that differ are changed, each one version on (0002).
// Returns the ids changed; nothing for a team not in the scope's league. Run by
// `teams.set_roster_visibility` (after its own versioned save of the team), by a
// continued team added as staff only and by a team restored from the bin.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function setLineageRosterVisibility(
  scope: LeagueScope,
  teamId: string,
  rosterVisibility: string,
): Promise<readonly string[]> {
  const tx = transactionOf(scope);
  const rows = await tx
    .updateTable('teams')
    .set({ roster_visibility: rosterVisibility })
    .where('league_id', '=', scope.leagueId)
    .where('roster_visibility', '<>', rosterVisibility)
    .where('lineage_id', '=', (eb) =>
      eb
        .selectFrom('teams as own_team')
        .select('own_team.lineage_id')
        .where('own_team.league_id', '=', scope.leagueId)
        .where('own_team.id', '=', teamId),
    )
    .returning('id')
    .execute();
  return rows.map((row) => row.id).sort();
}
