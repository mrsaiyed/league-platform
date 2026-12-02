// The teams of a team's lineage (T-605) whose season comes after its own (S-259, fix 4 of
// step 2.219): not in the bin, of a season not in the bin, ordered as the public site
// orders the lineage (roster-visibility-sql.ts: the season's start, a season with no start
// counting from the day it was made, then the day it was made), oldest first. Setting a
// team's roster setting sets it on these too, so the newest team always carries the
// admin's latest choice. Empty for a team not in the scope's league.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findLaterLineageTeamIds(
  scope: LeagueScope,
  teamId: string,
): Promise<readonly string[]> {
  const rows = await transactionOf(scope)
    .selectFrom('teams as later_team')
    .innerJoin('seasons as later_season', (join) =>
      join
        .onRef('later_season.league_id', '=', 'later_team.league_id')
        .onRef('later_season.id', '=', 'later_team.season_id'),
    )
    // Each side keeps its own league filter below (each is caught by its own case).
    .innerJoin('teams as own_team', 'own_team.lineage_id', 'later_team.lineage_id')
    .innerJoin('seasons as own_season', (join) =>
      join
        .onRef('own_season.league_id', '=', 'own_team.league_id')
        .onRef('own_season.id', '=', 'own_team.season_id'),
    )
    .select('later_team.id')
    .where('later_team.league_id', '=', scope.leagueId)
    .where('own_team.league_id', '=', scope.leagueId)
    .where('own_team.id', '=', teamId)
    .where('later_team.deleted_at', 'is', null)
    .where('later_season.deleted_at', 'is', null)
    .where(
      sql<boolean>`(coalesce(later_season.starts_on, later_season.created_at::date), later_season.created_at)
        > (coalesce(own_season.starts_on, own_season.created_at::date), own_season.created_at)`,
    )
    .orderBy(sql`coalesce(later_season.starts_on, later_season.created_at::date)`)
    .orderBy('later_season.created_at')
    .execute();
  return rows.map((row) => row.id);
}
