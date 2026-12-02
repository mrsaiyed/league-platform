// Several teams' rosters for their public pages, in one read whatever their number (step
// 2.232), each as listPublicRoster gives it: those on it now, then those who left, marked as
// former, each by place (P7 §2, R-17). Its own query rather than listPublicRoster's caller,
// so each file keeps its own league filters for the fence check. A name comes only from the
// one name function (T-81) under the league's audience and name rules; a person's id, birth
// date and contact details are never read into the answer (T-29, R-16): whether they are a
// child is worked out in SQL (R-28, minor-by-age-sql.ts). A roster kept to the team's staff
// (S-259) comes empty and marked not shared for anyone else.
import {
  publicRosterLine,
  rosterNotShared,
  rosterShared,
  type PublicDisplay,
  type PublicRoster,
  type PublicRosterLine,
} from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { isMinorSql, walkUpOfUnknownAgeSql } from './minor-by-age-sql.ts';
import { publicSeasonStatuses } from '../db/shown-statuses.ts';
import { rosterVisibilitySql } from './roster-visibility-sql.ts';

export async function listPublicRosters(
  scope: LeagueScope,
  teamIds: readonly string[],
  display: PublicDisplay,
): Promise<ReadonlyMap<string, PublicRoster>> {
  if (teamIds.length === 0) return new Map();
  const trx = transactionOf(scope);
  const league = await trx
    .selectFrom('leagues')
    .select('audience')
    .where('id', '=', scope.leagueId)
    .executeTakeFirst();
  // S-259: a roster kept to its staff is sent to no one else, so its people are not even
  // read for them (T-890). Only this league's teams are found, so no other id is echoed.
  const settings = await trx
    .selectFrom('teams')
    .select(['id', rosterVisibilitySql(scope.leagueId).as('roster_visibility')])
    .where('league_id', '=', scope.leagueId)
    .where('id', 'in', [...teamIds])
    .execute();
  const withheld = settings
    .filter(
      (team) =>
        !rosterShared(
          { leagueId: scope.leagueId, teamId: team.id, rosterVisibility: team.roster_visibility },
          display.viewer,
        ),
    )
    .map((team) => team.id);
  const sharedIds = teamIds.filter((id) => !withheld.includes(id));
  const rows =
    sharedIds.length === 0
      ? []
      : await trx
          .selectFrom('roster_entries')
          .innerJoin('teams', (join) =>
            join
              .onRef('teams.league_id', '=', 'roster_entries.league_id')
              .onRef('teams.id', '=', 'roster_entries.team_id'),
          )
          .innerJoin('seasons', (join) =>
            join
              .onRef('seasons.league_id', '=', 'teams.league_id')
              .onRef('seasons.id', '=', 'teams.season_id'),
          )
          .innerJoin('people', (join) =>
            join
              .onRef('people.league_id', '=', 'roster_entries.league_id')
              .onRef('people.id', '=', 'roster_entries.person_id'),
          )
          .select([
            'roster_entries.team_id as team_id',
            'roster_entries.id as entry_id',
            'roster_entries.jersey_number as jersey_number',
            'roster_entries.role as role',
            sql<string | null>`to_char(roster_entries.left_on, 'YYYY-MM-DD')`.as('left_on'),
            'people.first_name as first_name',
            'people.last_name as last_name',
            // R-28: worked out here, so the birth date never leaves the database.
            isMinorSql().as('is_minor'),
            walkUpOfUnknownAgeSql().as('walk_up'),
            'people.visibility as visibility',
            'people.deleted_at as person_deleted_at',
          ])
          .where('roster_entries.league_id', '=', scope.leagueId)
          .where('roster_entries.team_id', 'in', [...sharedIds])
          .where('teams.deleted_at', 'is', null)
          .where('seasons.deleted_at', 'is', null)
          .where('seasons.status', 'in', publicSeasonStatuses)
          .orderBy(sql`roster_entries.left_on asc nulls first`)
          .orderBy('roster_entries.sort')
          .orderBy('roster_entries.id')
          .execute();
  // An unknown audience is treated as youth: the careful reading.
  const audience =
    league?.audience === 'adult' || league?.audience === 'mixed' ? league.audience : 'youth';
  // Only teams with someone on them are in the answer: a team asked for is never echoed
  // back, so an id of another league comes back as nothing at all (T-65).
  const lines = new Map<string, PublicRosterLine[]>();
  for (const row of rows) {
    const team = lines.get(row.team_id) ?? [];
    lines.set(row.team_id, team);
    team.push(
      publicRosterLine(
        {
          entryId: row.entry_id,
          jerseyNumber: row.jersey_number,
          role: row.role,
          leftOn: row.left_on,
          firstName: row.first_name,
          lastName: row.last_name,
          isMinor: row.is_minor,
          ...(row.walk_up === true ? { walkUp: true as const } : {}),
          nameRequest: row.visibility,
          personBinned: row.person_deleted_at !== null,
        },
        audience,
        display,
      ),
    );
  }
  return new Map<string, PublicRoster>([
    ...[...lines].map(([id, team]): [string, PublicRoster] => [id, { shared: true, lines: team }]),
    ...withheld.map((id): [string, PublicRoster] => [id, rosterNotShared]),
  ]);
}
