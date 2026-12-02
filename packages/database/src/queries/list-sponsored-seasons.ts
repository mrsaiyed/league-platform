// The league's seasons not in the bin that have a sponsor not removed, in the scope's league
// (step 2.283 fix 1): League settings → Your site lists these beside the current seasons, so
// a past season's wrong sponsor can be renamed or removed. Only ids: each season's
// sponsors are read by `content.read_sponsors`, which checks who may.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listSponsoredSeasons(scope: LeagueScope): Promise<readonly string[]> {
  // Bounded: the league's seasons, a few a year.
  const rows = await transactionOf(scope)
    .selectFrom('sponsors')
    .innerJoin('seasons', (join) =>
      join
        .onRef('seasons.league_id', '=', 'sponsors.league_id')
        .onRef('seasons.id', '=', 'sponsors.season_id'),
    )
    .select('sponsors.season_id')
    .distinct()
    .where('sponsors.league_id', '=', scope.leagueId)
    .where('sponsors.removed_at', 'is', null)
    .where('seasons.deleted_at', 'is', null)
    .orderBy('sponsors.season_id')
    .execute();
  return rows.map((row) => row.season_id);
}
