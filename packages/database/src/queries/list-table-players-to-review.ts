// The review list (P7 §5.2; S-6, step 2.71): a season's players added at a scorer's
// table who still wait for an admin's review, with their team, number, name and the game
// they were added at. Never a person's private fields (R-16). A person or a team in the
// bin is left out. Every table is filtered to the league (T-28).
import type { TableReviewLine } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listTablePlayersToReview(
  scope: LeagueScope,
  seasonId: string,
): Promise<readonly TableReviewLine[]> {
  const rows = await transactionOf(scope)
    .selectFrom('roster_entries as r')
    .innerJoin('people as p', (join) =>
      join.onRef('p.league_id', '=', 'r.league_id').onRef('p.id', '=', 'r.person_id'),
    )
    .innerJoin('teams as t', (join) =>
      join.onRef('t.league_id', '=', 'r.league_id').onRef('t.id', '=', 'r.team_id'),
    )
    .innerJoin('games as g', (join) =>
      join.onRef('g.league_id', '=', 'r.league_id').onRef('g.id', '=', 'r.added_at_game_id'),
    )
    .select([
      'r.id',
      'r.version',
      'r.person_id',
      'p.first_name',
      'p.last_name',
      'r.jersey_number',
      'r.team_id',
      't.name as team_name',
      'r.added_at_game_id',
      'g.starts_at',
    ])
    .where('r.league_id', '=', scope.leagueId)
    .where('p.league_id', '=', scope.leagueId)
    .where('t.league_id', '=', scope.leagueId)
    .where('g.league_id', '=', scope.leagueId)
    .where('t.season_id', '=', seasonId)
    .where('r.needs_review', '=', true)
    .where('r.left_on', 'is', null)
    .where('p.deleted_at', 'is', null)
    .where('t.deleted_at', 'is', null)
    .orderBy('t.name')
    .orderBy('r.jersey_number')
    .orderBy('r.id')
    .execute();
  return rows.map((row) => ({
    rosterEntryId: row.id,
    version: row.version,
    personId: row.person_id,
    firstName: row.first_name,
    lastName: row.last_name,
    jerseyNumber: row.jersey_number,
    teamId: row.team_id,
    teamName: row.team_name,
    gameId: row.added_at_game_id ?? '',
    gameStartsAt: row.starts_at,
  }));
}
