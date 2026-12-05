// The scope's league's published site releases for Edit site's History (P5 §5, C-3, step
// 2.324, T-972): each one's number, when it was published and by whom, newest first. The
// publisher's name comes through public.access_list_names (0045, T-802), the one narrow way
// to another account's name: the name of someone who no longer holds a role in the league,
// or who gave none, is null. Nothing of a release's documents: History lists, and a
// restore reads the one release it copies (findSiteRelease).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export type SiteReleaseEntry = {
  /** The release's own id (the league's alone; core does not pass it on). */
  readonly id: string;
  readonly number: number;
  readonly publishedAt: Date;
  readonly publishedByAccountId: string;
};

/** The most a History lists: a league publishes a few times a week at most. */
export const siteReleasesListed = 500;

export async function listSiteReleases(scope: LeagueScope): Promise<SiteReleaseEntry[]> {
  const rows = await transactionOf(scope)
    .selectFrom('site_releases')
    .select(['id', 'number', 'published_at', 'published_by_account_id'])
    .where('league_id', '=', scope.leagueId)
    .orderBy('number', 'desc')
    .limit(siteReleasesListed)
    .execute();
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    publishedAt: new Date(row.published_at),
    publishedByAccountId: row.published_by_account_id,
  }));
}
