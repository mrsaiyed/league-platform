// Saves a club's place with the point found when saved (step 2.353, S-415), only if the
// club is still at `version` and not in the bin (T-46). Its teams' own places are untouched.
import type { PlacePoint } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** The new version, or undefined if the club is not there, is in the bin or moved on. */
export async function setClubPlace(
  scope: LeagueScope,
  clubId: string,
  place: { readonly text: string; readonly point: PlacePoint } | null,
  version: number,
): Promise<number | undefined> {
  const row = await transactionOf(scope)
    .updateTable('clubs')
    .set({
      place_text: place?.text ?? null,
      place_lat: place?.point.lat ?? null,
      place_lon: place?.point.lon ?? null,
    })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', clubId)
    .where('version', '=', version)
    .where('deleted_at', 'is', null)
    .returning('version')
    .executeTakeFirst();
  return row?.version;
}
