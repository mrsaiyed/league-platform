// Replaces the scope's league's draft design and the starting design it began from (step
// 2.311, T-959). The caller has checked the design against the written schema (T-91); the
// database checks its shape and size again (0020). Only while the site is still at
// `version`, the one the caller read (T-46, T-949): false when the league has no site or
// someone changed it since. Nothing is published: the next release takes it.
import type { JsonObject } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function updateSiteDesignDraft(
  scope: LeagueScope,
  draft: { readonly startingDesign: string; readonly design: JsonObject },
  version: number,
): Promise<boolean> {
  const updated = await transactionOf(scope)
    .updateTable('sites')
    .set({ design_draft: draft.design, starting_design: draft.startingDesign })
    .where('league_id', '=', scope.leagueId)
    .where('version', '=', version)
    .executeTakeFirst();
  return updated.numUpdatedRows > 0n;
}
