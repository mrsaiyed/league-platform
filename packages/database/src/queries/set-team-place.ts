// Saves a team's home venue and its own typed place with the point found when saved
// (step 2.353, T-1093), only if the team is still at `version` and not in the bin (T-46).
import type { TeamPlaceChange } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** The new version, or undefined if the team is not there, is in the bin or moved on. */
export async function setTeamPlace(
  scope: LeagueScope,
  teamId: string,
  change: TeamPlaceChange,
  version: number,
): Promise<number | undefined> {
  const row = await transactionOf(scope)
    .updateTable('teams')
    .set({
      home_venue_id: change.homeVenueId,
      place_text: change.own?.text ?? null,
      place_lat: change.own?.point.lat ?? null,
      place_lon: change.own?.point.lon ?? null,
      // Step 2.364 (S-450): "No place yet" chosen, so the school's place is not taken.
      place_none: change.noPlace,
    })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', teamId)
    .where('version', '=', version)
    .where('deleted_at', 'is', null)
    .returning('version')
    .executeTakeFirst();
  return row?.version;
}
