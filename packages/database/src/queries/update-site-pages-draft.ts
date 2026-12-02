// Replaces the scope's league's draft pages document (Edit site, step 2.308). The caller
// has checked it against the written schema and its size (T-91, T-946); the database
// checks its shape and its megabyte again (0059). False when the league has no site.
import type { JsonObject } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function updateSitePagesDraft(
  scope: LeagueScope,
  pages: JsonObject,
): Promise<boolean> {
  const updated = await transactionOf(scope)
    .updateTable('sites')
    .set({ pages_draft: pages })
    .where('league_id', '=', scope.leagueId)
    .executeTakeFirst();
  return updated.numUpdatedRows > 0n;
}
