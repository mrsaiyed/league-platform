// A sponsor not removed, in the scope's league (step 2.283).
import type { SponsorRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { sponsorColumns, sponsorOf } from './sponsor-row.ts';

export async function findSponsor(
  scope: LeagueScope,
  sponsorId: string,
): Promise<SponsorRecord | undefined> {
  const row = await transactionOf(scope)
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
    .where('sponsors.id', '=', sponsorId)
    .where('sponsors.removed_at', 'is', null)
    .executeTakeFirst();
  return row === undefined ? undefined : sponsorOf(row);
}
