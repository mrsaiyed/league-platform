// A club (a school, T3 §4) of the scope's league by id, in the bin or not, with its place
// as stored (step 2.353, S-415). Undefined if it is not in the scope's league. With
// `share`, the row is held shared until the transaction ends (fix 2): a team put in the
// school is not put in while the school is binned, nor the school binned under it.
import type { ClubRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { pointOf } from './list-team-places.ts';

export async function findClub(
  scope: LeagueScope,
  clubId: string,
  lock?: 'share',
): Promise<ClubRecord | undefined> {
  const query = transactionOf(scope)
    .selectFrom('clubs')
    .select(['id', 'name', 'place_text', 'place_lat', 'place_lon', 'deleted_at', 'version'])
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', clubId);
  const row = await (lock === 'share' ? query.forShare() : query).executeTakeFirst();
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
