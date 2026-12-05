// Replaces the scope's league's whole draft at once (step 2.324, T-972): its design, the
// starting design it began from and its pages, as "Restore to draft" copies a published
// release into it. One write, so the site's version moves once (0020's on_row_update) and
// a save or publish drawn before it is refused (T-949). Only while the site is still at
// `version`, the one the caller read (T-46): false when the league has no site or someone
// changed it since. The caller has checked both documents (T-91); nothing is published,
// and nothing outside the site's own row is touched (C-3).
import type { JsonObject } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function updateSiteDraft(
  scope: LeagueScope,
  draft: {
    readonly startingDesign: string;
    readonly design: JsonObject;
    readonly pages: JsonObject;
  },
  version: number,
): Promise<boolean> {
  const updated = await transactionOf(scope)
    .updateTable('sites')
    .set({
      design_draft: draft.design,
      starting_design: draft.startingDesign,
      pages_draft: draft.pages,
    })
    .where('league_id', '=', scope.leagueId)
    .where('version', '=', version)
    .executeTakeFirst();
  return updated.numUpdatedRows > 0n;
}
