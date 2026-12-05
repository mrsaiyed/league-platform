// An award given as the admin's screen reads it (step 2.305), shared by the list and the
// find: its award, round, winner by name as staff see it, and kept note. Removed awards
// and awards of a removed award are left out. Not a module's way in: the two queries' own.
import type { GivenAwardRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export function givenAwards(scope: LeagueScope) {
  return transactionOf(scope)
    .selectFrom('awards')
    .innerJoin('award_types', (join) =>
      join
        .onRef('award_types.league_id', '=', 'awards.league_id')
        .onRef('award_types.id', '=', 'awards.award_type_id'),
    )
    .leftJoin('rounds', (join) =>
      join
        .onRef('rounds.league_id', '=', 'awards.league_id')
        .onRef('rounds.id', '=', 'awards.round_id'),
    )
    .leftJoin('people', (join) =>
      join
        .onRef('people.league_id', '=', 'awards.league_id')
        .onRef('people.id', '=', 'awards.person_id'),
    )
    .leftJoin('teams', (join) =>
      join
        .onRef('teams.league_id', '=', 'awards.league_id')
        .onRef('teams.id', '=', 'awards.team_id'),
    )
    .select([
      'awards.id as id',
      'awards.season_id as season_id',
      'awards.award_type_id as award_type_id',
      'award_types.name as type_name',
      'award_types.cadence as cadence',
      'award_types.sort_order as type_sort',
      'awards.round_id as round_id',
      'rounds.number as round_number',
      'awards.person_id as person_id',
      'people.first_name as first_name',
      'people.last_name as last_name',
      'awards.team_id as team_id',
      'teams.name as team_name',
      'awards.note as note',
      'awards.version as version',
    ])
    .where('awards.league_id', '=', scope.leagueId)
    .where('awards.removed_at', 'is', null)
    .where('award_types.removed_at', 'is', null);
}

type Row = Awaited<ReturnType<ReturnType<typeof givenAwards>['execute']>>[number];

export function givenAwardOf(row: Row): GivenAwardRecord {
  return {
    id: row.id,
    seasonId: row.season_id,
    awardTypeId: row.award_type_id,
    typeName: row.type_name,
    cadence: row.cadence === 'season' ? 'season' : 'round',
    roundId: row.round_id,
    roundNumber: row.round_number,
    personId: row.person_id,
    personName:
      row.person_id === null ? null : `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim(),
    teamId: row.team_id,
    teamName: row.team_name,
    note: row.note,
    version: row.version,
  };
}
