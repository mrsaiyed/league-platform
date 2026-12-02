// Replaces the scope's league's draft pages document (Edit site, step 2.308). The caller
// has checked it against the written schema and its size (T-91, T-946); the database
// checks its shape and its megabyte again (0059). Only while the site is still at
// `version`, the one the editor read (T-46, T-949): false when the league has no site or
// someone changed it since.
import type { JsonObject } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function updateSitePagesDraft(
  scope: LeagueScope,
  pages: JsonObject,
  version: number,
): Promise<boolean> {
  const updated = await transactionOf(scope)
    .updateTable('sites')
    .set({ pages_draft: pages })
    .where('league_id', '=', scope.leagueId)
    .where('version', '=', version)
    .executeTakeFirst();
  return updated.numUpdatedRows > 0n;
}
