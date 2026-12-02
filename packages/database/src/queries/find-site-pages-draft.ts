// The scope's league's draft pages document (Edit site, step 2.308): what its site's
// `pages_draft` holds, as the database holds it. Undefined for a league with no site.
// Never drawn for a visitor (A-9, C-3): the public pages read the latest release
// (find-published-pages.ts). Whoever uses it checks it against the written schema first (T-91).
import type { JsonValue } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findSitePagesDraft(scope: LeagueScope): Promise<JsonValue | undefined> {
  const site = await transactionOf(scope)
    .selectFrom('sites')
    .select('pages_draft')
    .where('league_id', '=', scope.leagueId)
    .executeTakeFirst();
  return site?.pages_draft;
}
