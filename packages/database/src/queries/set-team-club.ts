// Puts a team in a school of the scope's league, or none (step 2.353, fix 1, S-428), only
// if the team is still at `version` and not in the bin (T-46). The school is checked by the
// command first; the foreign key (league_id, club_id) refuses one of another league.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** The new version, or undefined if the team is not there, is in the bin or moved on. */
export async function setTeamClub(
  scope: LeagueScope,
  teamId: string,
  clubId: string | null,
  version: number,
): Promise<number | undefined> {
  const row = await transactionOf(scope)
    .updateTable('teams')
    .set({ club_id: clubId })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', teamId)
    .where('version', '=', version)
    .where('deleted_at', 'is', null)
    .returning('version')
    .executeTakeFirst();
  return row?.version;
}
