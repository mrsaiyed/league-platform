// S-259 as the public reads it (fixes 2 to 5 of step 2.219): the roster setting belongs to
// the team's lineage (the same team in other seasons, T-605), not to one season's row. A
// team's roster is withheld when its own row OR ANY team of its lineage says "staff only":
// any season, any status, the bin included. There is no order of seasons to follow, so
// changing a season's start, completing it, binning a team or bringing one back changes
// nothing. The save writes the one value on every team of the lineage
// (set-lineage-roster-visibility.ts), so "shown" on one team clears every season. No row is
// rewritten by a read. The expressions read `teams.roster_visibility` and
// `teams.lineage_id`, so they are used in a query whose teams table is named `teams`.
// Run by list-public-roster.ts, list-public-rosters.ts, find-public-team.ts,
// list-public-teams.ts, list-game-teams.ts and list-season-teams.ts; the admin's own reads
// (find-team.ts, list-staff-season-teams.ts) keep the row's own value, which its switch
// shows. `lineageRosterVisibilitySql` is also what a continued or copied team starts with
// (T-892: find-lineage-roster-visibility.ts, copy-season-setup.ts).
import { sql, type RawBuilder } from 'kysely';

/** 'staff' when any team of the `teams` row's lineage (the bin included) says so, else 'shown'. */
export function lineageRosterVisibilitySql(leagueId: string): RawBuilder<string> {
  return sql<string>`(case when exists (select 1
      from teams as lineage_team
     where lineage_team.league_id = ${leagueId}
       and lineage_team.lineage_id = teams.lineage_id
       and lineage_team.roster_visibility = 'staff')
    then 'staff' else 'shown' end)`;
}

/** 'staff' or 'shown': the roster setting the public site follows for the `teams` row. */
export function rosterVisibilitySql(leagueId: string): RawBuilder<string> {
  return sql<string>`(case when teams.roster_visibility = 'staff'
      or ${lineageRosterVisibilitySql(leagueId)} = 'staff'
    then 'staff' else 'shown' end)`;
}
