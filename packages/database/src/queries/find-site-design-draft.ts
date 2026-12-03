// The scope's league's draft design (step 2.311, T-959): what its site's `design_draft` and
// `starting_design` hold, as the database holds them, and the site's version, which a save
// names (T-46, T-949). Undefined for a league with no site. Every release sets the draft to
// the design it published (insert-site-release.ts), so the draft differs from the published
// design only after a design draft was saved on its own. Never drawn for a visitor (A-9):
// the public pages read the latest release. Whoever uses it checks it against the written
// schema first (T-91).
import type { JsonValue } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export type SiteDesignDraft = {
  readonly design: JsonValue;
  readonly startingDesign: string;
  readonly version: number;
};

export async function findSiteDesignDraft(
  scope: LeagueScope,
): Promise<SiteDesignDraft | undefined> {
  const site = await transactionOf(scope)
    .selectFrom('sites')
    .select(['design_draft', 'starting_design', 'version'])
    .where('league_id', '=', scope.leagueId)
    .executeTakeFirst();
  return site === undefined
    ? undefined
    : { design: site.design_draft, startingDesign: site.starting_design, version: site.version };
}
