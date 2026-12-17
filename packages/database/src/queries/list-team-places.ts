// Where the teams are (step 2.353, T-1093): the teams of a season not in the bin, or the
// one team named (in the bin or not), each with its home venue, its own typed place and its
// club's place, as stored. Core puts them in order (resolveTeamPlace). Staff only (S-405):
// only the team read and the place commands call this; no public read selects these columns.
import type { TeamPlaceRow } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

type Numeric = string | number | null;

/** A point from two numeric columns, or null when they are empty. */
export function pointOf(lat: Numeric, lon: Numeric): { lat: number; lon: number } | null {
  return lat === null || lon === null ? null : { lat: Number(lat), lon: Number(lon) };
}

export async function listTeamPlaces(
  scope: LeagueScope,
  where: { readonly seasonId: string } | { readonly teamId: string },
): Promise<readonly TeamPlaceRow[]> {
  let query = transactionOf(scope)
    .selectFrom('teams as t')
    // Each join follows the composite key 0070 stores (league_id with the id), so a home
    // venue or a school is always the team's own league's; the where keeps the team's.
    .leftJoin('venues as v', (join) =>
      join.onRef('v.id', '=', 't.home_venue_id').onRef('v.league_id', '=', 't.league_id'),
    )
    .leftJoin('clubs as c', (join) =>
      join.onRef('c.id', '=', 't.club_id').onRef('c.league_id', '=', 't.league_id'),
    )
    .select([
      't.id as team_id',
      't.name as team_name',
      't.division_id',
      't.place_text',
      't.place_lat',
      't.place_lon',
      't.place_none',
      'v.id as venue_id',
      'v.name as venue_name',
      'v.deleted_at as venue_deleted_at',
      'v.place_lat as venue_lat',
      'v.place_lon as venue_lon',
      'c.id as club_id',
      'c.name as club_name',
      'c.deleted_at as club_deleted_at',
      'c.place_text as club_text',
      'c.place_lat as club_lat',
      'c.place_lon as club_lon',
    ])
    .where('t.league_id', '=', scope.leagueId);
  query =
    'teamId' in where
      ? query.where('t.id', '=', where.teamId)
      : query.where('t.season_id', '=', where.seasonId).where('t.deleted_at', 'is', null);
  // Bounded: one team by id, or the teams of one season not in the bin, which the nearest
  // and farthest need whole (a season holds a league's teams of one program).
  const rows = await query.orderBy('t.name').orderBy('t.id').execute();
  return rows.map((row) => ({
    teamId: row.team_id,
    name: row.team_name,
    divisionId: row.division_id,
    homeVenue:
      row.venue_id === null || row.venue_name === null
        ? null
        : {
            id: row.venue_id,
            name: row.venue_name,
            binned: row.venue_deleted_at !== null,
            point: pointOf(row.venue_lat, row.venue_lon),
          },
    own:
      row.place_text === null
        ? null
        : { text: row.place_text, point: pointOf(row.place_lat, row.place_lon) },
    noPlace: row.place_none,
    club:
      row.club_id === null || row.club_name === null
        ? null
        : {
            id: row.club_id,
            name: row.club_name,
            binned: row.club_deleted_at !== null,
            place:
              row.club_text === null
                ? null
                : { text: row.club_text, point: pointOf(row.club_lat, row.club_lon) },
          },
  }));
}
