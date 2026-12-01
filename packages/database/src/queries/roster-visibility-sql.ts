// S-259 as the public reads it (fix 2 of step 2.219): a team row holds its own season's
// setting, but a school reads "team" as its team across the seasons. So a team's roster
// counts as kept to its staff when its own row says so, or when any team of its lineage
// (the same team in other seasons, T-605) in a season not archived says so: a season not
// in the bin and not completed (an archived season is the completed state, T-376), and a
// team not in the bin. Setting this season's team to staff only therefore withholds last
// season's page, box scores, leaders and player pages too, and switching it back shows
// them again; a completed season keeps what its own row said while it ran. No row is
// rewritten: the reads ask. The expression reads `teams.roster_visibility` and
// `teams.lineage_id`, so it is used in a query whose teams table is named `teams`.
// Run by list-public-roster.ts, list-public-rosters.ts, find-public-team.ts,
// list-public-teams.ts, list-game-teams.ts and list-season-teams.ts; the admin's own reads
// (find-team.ts, list-staff-season-teams.ts) keep the row's own value, which its switch shows.
import { sql, type RawBuilder } from 'kysely';
import { archivedSeasonStatus } from '../db/shown-statuses.ts';

/** 'staff' or 'shown': the roster setting the public site follows for the `teams` row. */
export function rosterVisibilitySql(leagueId: string): RawBuilder<string> {
  return sql<string>`(case when teams.roster_visibility = 'staff' or exists (
    select 1
      from teams as lineage_team
      join seasons as lineage_season
        on lineage_season.league_id = lineage_team.league_id
       and lineage_season.id = lineage_team.season_id
     where lineage_team.league_id = ${leagueId}
       and lineage_team.lineage_id = teams.lineage_id
       and lineage_team.roster_visibility = 'staff'
       and lineage_team.deleted_at is null
       and lineage_season.deleted_at is null
       and lineage_season.status <> ${sql.lit(archivedSeasonStatus)}
  ) then 'staff' else 'shown' end)`;
}
