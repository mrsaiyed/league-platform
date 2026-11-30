// Keeps the league's own words (step 2.139, U-4) as a versioned document (0003,
// leagues_wording_document), only if the league is still at `version` (T-46; the
// database adds one to the version itself, 0002).
import { wordingDocument, type LeagueWording } from '@srleagues/contracts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** The league's new version, or undefined if it moved on, is in the bin, or is out of sight. */
export async function updateLeagueWording(
  scope: LeagueScope,
  wording: LeagueWording,
  version: number,
): Promise<number | undefined> {
  const row = await transactionOf(scope)
    .updateTable('leagues')
    .set({ wording: wordingDocument(wording) })
    .where('id', '=', scope.leagueId)
    .where('version', '=', version)
    .where('deleted_at', 'is', null)
    .returning('version')
    .executeTakeFirst();
  return row?.version;
}
