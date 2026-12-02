// A season's awards for its public page (step 2.282), in the scope's league: each with its
// award's name and order, its round, and its winner. A person is read for display only
// (first and last name, whether a child worked out in SQL, their own request): never their
// id, birth date or contact details (T-29, R-16, R-28). A person in the bin is read as no
// person, so nobody's name comes back from the bin. Only a season the public may see.
// Fix 1: with each person, every roster place they hold in that season (the bin and those
// who left included) and its team's roster setting (S-259, as the public reads it) and
// statistics level, so core names them only as a box score or a roster would. Fix 2: and
// whether that team is in the bin (such a place vetoes, but never names alone).
import {
  nameRequests,
  statsVisibilities,
  type NameRequest,
  type SeasonAwardRow,
  type StatsVisibility,
  type TeamStatsSetting,
} from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { publicSeasonStatuses } from '../db/shown-statuses.ts';
import { isMinorSql, walkUpOfUnknownAgeSql } from './minor-by-age-sql.ts';
import { rosterVisibilitySql } from './roster-visibility-sql.ts';

const knownRequest = (value: string | null): NameRequest =>
  nameRequests.find((request) => request === value) ?? 'removed';

// A level not known reads as the narrowest one (S-22).
const knownLevel = (value: string): StatsVisibility =>
  statsVisibilities.find((level) => level === value) ?? 'staff';

export async function listSeasonAwards(
  scope: LeagueScope,
  seasonId: string,
): Promise<readonly SeasonAwardRow[]> {
  // Bounded: one season's awards, a few per week; every one is shown.
  const rows = await transactionOf(scope)
    .selectFrom('awards')
    .innerJoin('award_types', (join) =>
      join
        .onRef('award_types.league_id', '=', 'awards.league_id')
        .onRef('award_types.id', '=', 'awards.award_type_id'),
    )
    .innerJoin('seasons', (join) =>
      join
        .onRef('seasons.league_id', '=', 'awards.league_id')
        .onRef('seasons.id', '=', 'awards.season_id'),
    )
    .leftJoin('rounds', (join) =>
      join
        .onRef('rounds.league_id', '=', 'awards.league_id')
        .onRef('rounds.id', '=', 'awards.round_id'),
    )
    .leftJoin('people', (join) =>
      join
        .onRef('people.league_id', '=', 'awards.league_id')
        .onRef('people.id', '=', 'awards.person_id')
        .on('people.deleted_at', 'is', null),
    )
    .leftJoin('teams', (join) =>
      join
        .onRef('teams.league_id', '=', 'awards.league_id')
        .onRef('teams.id', '=', 'awards.team_id')
        .on('teams.deleted_at', 'is', null),
    )
    .select([
      'awards.id as award_id',
      'awards.award_type_id as award_type_id',
      'award_types.name as type_name',
      'award_types.sort_order as type_sort',
      'award_types.cadence as cadence',
      'awards.round_id as round_id',
      'rounds.number as round_number',
      'rounds.label as round_label',
      'awards.sort_order as sort_order',
      'people.id as person_found',
      'people.first_name as first_name',
      'people.last_name as last_name',
      isMinorSql().as('is_minor'),
      walkUpOfUnknownAgeSql().as('walk_up'),
      'people.visibility as visibility',
      'teams.name as team_name',
      'teams.id as team_id',
      'awards.note as note',
    ])
    .where('awards.league_id', '=', scope.leagueId)
    .where('awards.season_id', '=', seasonId)
    // Removed by the admin (2.305): the award, or the award it is of.
    .where('awards.removed_at', 'is', null)
    .where('award_types.removed_at', 'is', null)
    .where('seasons.deleted_at', 'is', null)
    .where('seasons.status', 'in', publicSeasonStatuses)
    .orderBy('awards.sort_order')
    .orderBy('awards.id')
    .execute();
  const personIds = [
    ...new Set(rows.flatMap((row) => (row.person_found === null ? [] : [row.person_found]))),
  ];
  const places =
    personIds.length === 0
      ? []
      : // Bounded: the season's roster places of the people given its awards, a few each.
        await transactionOf(scope)
          .selectFrom('roster_entries')
          .innerJoin('teams', (join) =>
            join
              .onRef('teams.league_id', '=', 'roster_entries.league_id')
              .onRef('teams.id', '=', 'roster_entries.team_id'),
          )
          .select([
            'roster_entries.person_id as person_id',
            'teams.id as team_id',
            'teams.stats_visibility as stats_visibility',
            'teams.deleted_at as team_deleted_at',
            rosterVisibilitySql(scope.leagueId).as('roster_visibility'),
          ])
          .where('roster_entries.league_id', '=', scope.leagueId)
          .where('teams.league_id', '=', scope.leagueId)
          .where('teams.season_id', '=', seasonId)
          .where('roster_entries.person_id', 'in', personIds)
          .orderBy('teams.id')
          .execute();
  const placesOf = new Map<string, (TeamStatsSetting & { readonly teamInBin?: true })[]>();
  for (const place of places) {
    const list = placesOf.get(place.person_id) ?? [];
    list.push({
      leagueId: scope.leagueId,
      teamId: place.team_id,
      statsVisibility: knownLevel(place.stats_visibility),
      rosterVisibility: place.roster_visibility,
      ...(place.team_deleted_at === null ? {} : { teamInBin: true as const }),
    });
    placesOf.set(place.person_id, list);
  }
  return rows.map((row) => ({
    awardId: row.award_id,
    awardTypeId: row.award_type_id,
    typeName: row.type_name,
    typeSort: row.type_sort,
    cadence: row.cadence === 'season' ? ('season' as const) : ('round' as const),
    roundId: row.round_id,
    roundNumber: row.round_number,
    roundLabel: row.round_label,
    sortOrder: row.sort_order,
    person:
      row.person_found === null
        ? null
        : {
            firstName: row.first_name ?? '',
            lastName: row.last_name ?? '',
            isMinor: row.is_minor,
            // Anything not known counts as a request to be taken off (R-17).
            nameRequest: knownRequest(row.visibility),
            ...(row.walk_up === true ? { walkUp: true as const } : {}),
          },
    places: row.person_found === null ? [] : (placesOf.get(row.person_found) ?? []),
    teamName: row.team_name,
    teamId: row.team_id,
    note: row.note,
  }));
}
