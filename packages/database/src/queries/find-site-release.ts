// One published release of the scope's league's site, by its number, as the database holds
// it (step 2.324, T-972): what "Restore to draft" copies into the draft. Unchecked: the
// caller checks its design and pages against the written schemas first (T-91). Undefined
// when the league has no release of that number.
import type { JsonValue } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export type StoredSiteRelease = {
  readonly number: number;
  readonly startingDesign: string;
  readonly design: JsonValue;
  readonly pages: JsonValue;
};

export async function findSiteRelease(
  scope: LeagueScope,
  number: number,
): Promise<StoredSiteRelease | undefined> {
  const release = await transactionOf(scope)
    .selectFrom('site_releases')
    .select(['number', 'starting_design', 'design', 'pages'])
    .where('league_id', '=', scope.leagueId)
    .where('number', '=', number)
    .executeTakeFirst();
  return release === undefined
    ? undefined
    : {
        number: release.number,
        startingDesign: release.starting_design,
        design: release.design,
        pages: release.pages,
      };
}
