// S-259 as the public reads it (fixes 2 and 3 of step 2.219): a team row holds its own
// season's setting, but a school reads "team" as its team across the seasons. So the
// lineage (the same team in other seasons, T-605) follows its NEWEST team: the team not in
// the bin, of a season not in the bin, whose season starts last (a season with no start
// date counts from the day it was made), whatever that season's status. When that team is
// staff only, every season of the lineage is withheld; a team's own "staff only" row is
// always withheld in its own season. Completing a season changes nothing; binning the
// newest team hands the say to the one before. Setting this season's (or next season's)
// team to staff only therefore withholds last season's page, box scores, leaders and
// player pages too, and switching it back shows them again. No row is rewritten: the
// reads ask. The expressions read `teams.roster_visibility` and `teams.lineage_id`, so
// they are used in a query whose teams table is named `teams`.
// Run by list-public-roster.ts, list-public-rosters.ts, find-public-team.ts,
// list-public-teams.ts, list-game-teams.ts and list-season-teams.ts; the admin's own reads
// (find-team.ts, list-staff-season-teams.ts) keep the row's own value, which its switch
// shows. `lineageRosterVisibilitySql` is also what a continued or copied team starts with
// (T-892: find-lineage-roster-visibility.ts, copy-season-setup.ts).
import { sql, type RawBuilder } from 'kysely';

/**
 * The roster setting of the newest team of the `teams` row's lineage (not in the bin, of a
 * season not in the bin), or null when there is none.
 */
export function lineageRosterVisibilitySql(leagueId: string): RawBuilder<string | null> {
  return sql<string | null>`(select newest_team.roster_visibility
      from teams as newest_team
      join seasons as newest_season
        on newest_season.league_id = newest_team.league_id
       and newest_season.id = newest_team.season_id
     where newest_team.league_id = ${leagueId}
       and newest_team.lineage_id = teams.lineage_id
       and newest_team.deleted_at is null
       and newest_season.deleted_at is null
     order by coalesce(newest_season.starts_on, newest_season.created_at::date) desc,
              newest_season.created_at desc,
              newest_team.id desc
     limit 1)`;
}

/** 'staff' or 'shown': the roster setting the public site follows for the `teams` row. */
export function rosterVisibilitySql(leagueId: string): RawBuilder<string> {
  return sql<string>`(case when teams.roster_visibility = 'staff'
      or ${lineageRosterVisibilitySql(leagueId)} = 'staff'
    then 'staff' else 'shown' end)`;
}
