// Every logo kept in the scope's league, without their files (step 2.274, 0046): the
// league's own (team null) and its teams', for the pages that show them.
import type { LogoRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listLogos(scope: LeagueScope): Promise<LogoRecord[]> {
  // Bounded: the league's crest and one logo a team kept, read only by the pages that draw
  // team logos (every page's header reads the crest alone, findLogo with no team).
  const rows = await transactionOf(scope)
    .selectFrom('logos')
    .select(['id', 'team_id', 'width', 'height'])
    .where('league_id', '=', scope.leagueId)
    // A sponsor's logo (step 2.323) is read with its sponsor, never as the league's own.
    .where('sponsor_id', 'is', null)
    .orderBy('id')
    .execute();
  return rows.map((row) => ({
    id: row.id,
    teamId: row.team_id,
    width: row.width,
    height: row.height,
  }));
}
