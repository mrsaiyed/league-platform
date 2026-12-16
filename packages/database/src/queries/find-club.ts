// A club (a school, T3 §4) of the scope's league by id, in the bin or not, with its place
// as stored (step 2.353, S-415). Undefined if it is not in the scope's league.
import type { ClubRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { pointOf } from './list-team-places.ts';

export async function findClub(
  scope: LeagueScope,
  clubId: string,
): Promise<ClubRecord | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('clubs')
    .select(['id', 'name', 'place_text', 'place_lat', 'place_lon', 'deleted_at', 'version'])
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', clubId)
    .executeTakeFirst();
  if (row === undefined) return undefined;
  return {
    id: row.id,
    name: row.name,
    place:
      row.place_text === null
        ? null
        : { text: row.place_text, point: pointOf(row.place_lat, row.place_lon) },
    binned: row.deleted_at !== null,
    version: row.version,
  };
}
