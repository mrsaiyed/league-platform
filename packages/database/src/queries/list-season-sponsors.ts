// A season's sponsors for the public site (step 2.283): the league's home and its sponsors
// page, in the scope's league. Only a season the public may see, only sponsors not
// removed, in their order; a division in the bin is read as none.
import type { SponsorRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { publicSeasonStatuses } from '../db/shown-statuses.ts';
import { sponsorColumns, sponsorOf } from './sponsor-row.ts';

export async function listSeasonSponsors(
  scope: LeagueScope,
  seasonId: string,
): Promise<readonly SponsorRecord[]> {
  // Bounded: one season's sponsors, at most sponsorsPerSeasonMax (100) by the commands.
  const rows = await transactionOf(scope)
    .selectFrom('sponsors')
    .innerJoin('seasons', (join) =>
      join
        .onRef('seasons.league_id', '=', 'sponsors.league_id')
        .onRef('seasons.id', '=', 'sponsors.season_id'),
    )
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
    .where('seasons.deleted_at', 'is', null)
    .where('seasons.status', 'in', publicSeasonStatuses)
    .orderBy('sponsors.sort_order')
    .orderBy('sponsors.id')
    .execute();
  return rows.map(sponsorOf);
}
