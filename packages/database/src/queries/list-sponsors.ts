// A season's sponsors not removed, in their order, in the scope's league (step 2.283): for
// League settings and the sponsor commands. A division in the bin is read as none.
import type { SponsorRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { sponsorColumns, sponsorOf } from './sponsor-row.ts';

export async function listSponsors(
  scope: LeagueScope,
  seasonId: string,
): Promise<readonly SponsorRecord[]> {
  // Bounded: one season's sponsors, at most sponsorsPerSeasonMax (100) by the commands.
  const rows = await transactionOf(scope)
    .selectFrom('sponsors')
    .leftJoin('divisions', (join) =>
      join
        .onRef('divisions.league_id', '=', 'sponsors.league_id')
        .onRef('divisions.id', '=', 'sponsors.division_id')
        .on('divisions.deleted_at', 'is', null),
    )
    .leftJoin('logos', (join) =>
      join
        .onRef('logos.league_id', '=', 'sponsors.league_id')
        .onRef('logos.sponsor_id', '=', 'sponsors.id'),
    )
    .select(sponsorColumns)
    .where('sponsors.league_id', '=', scope.leagueId)
    .where('sponsors.season_id', '=', seasonId)
    .where('sponsors.removed_at', 'is', null)
    .orderBy('sponsors.sort_order')
    .orderBy('sponsors.id')
    .execute();
  return rows.map(sponsorOf);
}
