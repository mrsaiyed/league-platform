// A roster entry's facts as the scorer's table left them, for the admin's review (S-6,
// S-45, step 2.71): where it was added and whether it waits for review. A person or a
// team in the bin is not found. Every table is filtered to the league (T-28).
import type { TableEntry } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findTableEntry(
  scope: LeagueScope,
  entryId: string,
): Promise<TableEntry | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('roster_entries as r')
    .innerJoin('people as p', (join) =>
      join.onRef('p.league_id', '=', 'r.league_id').onRef('p.id', '=', 'r.person_id'),
    )
    .innerJoin('teams as t', (join) =>
      join.onRef('t.league_id', '=', 'r.league_id').onRef('t.id', '=', 'r.team_id'),
    )
    .select(['r.team_id', 'r.person_id', 'r.added_at_game_id', 'r.needs_review', 'r.version'])
    .where('r.league_id', '=', scope.leagueId)
    .where('p.league_id', '=', scope.leagueId)
    .where('t.league_id', '=', scope.leagueId)
    .where('r.id', '=', entryId)
    .where('r.left_on', 'is', null)
    .where('p.deleted_at', 'is', null)
    .where('t.deleted_at', 'is', null)
    .executeTakeFirst();
  return row === undefined
    ? undefined
    : {
        teamId: row.team_id,
        personId: row.person_id,
        addedAtGameId: row.added_at_game_id,
        needsReview: row.needs_review,
        version: row.version,
      };
}
