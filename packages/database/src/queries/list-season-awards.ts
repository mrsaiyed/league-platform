// A season's awards for its public page (step 2.282), in the scope's league: each with its
// award's name and order, its round, and its winner. A person is read for display only
// (first and last name, whether a child worked out in SQL, their own request): never their
// id, birth date or contact details (T-29, R-16, R-28). A person in the bin is read as no
// person, so nobody's name comes back from the bin. Only a season the public may see.
import { nameRequests, type NameRequest, type SeasonAwardRow } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { publicSeasonStatuses } from '../db/shown-statuses.ts';
import { isMinorSql, walkUpOfUnknownAgeSql } from './minor-by-age-sql.ts';

const knownRequest = (value: string | null): NameRequest =>
  nameRequests.find((request) => request === value) ?? 'removed';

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
      'awards.award_type_id as award_type_id',
      'award_types.name as type_name',
      'award_types.sort_order as type_sort',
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
      'awards.note as note',
    ])
    .where('awards.league_id', '=', scope.leagueId)
    .where('awards.season_id', '=', seasonId)
    .where('seasons.deleted_at', 'is', null)
    .where('seasons.status', 'in', publicSeasonStatuses)
    .orderBy('awards.sort_order')
    .orderBy('awards.id')
    .execute();
  return rows.map((row) => ({
    awardTypeId: row.award_type_id,
    typeName: row.type_name,
    typeSort: row.type_sort,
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
    teamName: row.team_name,
    note: row.note,
  }));
}
