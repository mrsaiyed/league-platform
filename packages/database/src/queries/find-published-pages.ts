// The scope's league's published pages (T5 §2, step 2.307, T-937): the pages document its
// latest site release holds, and that release's number. The public site is drawn from the
// latest release, never from a draft (A-9, C-3). Undefined for a league with no release,
// whose pages are all drawn in their defaults. The document comes back as the database
// holds it: whoever draws it checks it against the written schema first (T-91), so a
// document of an older or a broken shape is never drawn.
import type { JsonValue } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export type PublishedPages = {
  readonly number: number;
  readonly pages: JsonValue;
};

export async function findPublishedPages(scope: LeagueScope): Promise<PublishedPages | undefined> {
  const release = await transactionOf(scope)
    .selectFrom('site_releases')
    .select(['number', 'pages'])
    .where('league_id', '=', scope.leagueId)
    .orderBy('number', 'desc')
    .limit(1)
    .executeTakeFirst();
  return release === undefined ? undefined : { number: release.number, pages: release.pages };
}
