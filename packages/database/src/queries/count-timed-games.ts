// How many of the scope's league's games have a time entered, not counting the bin (step
// 2.328): a game's time is kept as a moment and shown in the league's zone, so a new zone
// moves the shown hour of each of these, and Profile says how many before the save.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function countTimedGames(scope: LeagueScope): Promise<number> {
  const row = await transactionOf(scope)
    .selectFrom('games as g')
    .innerJoin('seasons as s', (join) =>
      join.onRef('s.league_id', '=', 'g.league_id').onRef('s.id', '=', 'g.season_id'),
    )
    .select(sql<number>`count(*)::int`.as('timed'))
    .where('g.league_id', '=', scope.leagueId)
    .where('g.deleted_at', 'is', null)
    .where('s.deleted_at', 'is', null)
    .where('g.starts_at', 'is not', null)
    .executeTakeFirst();
  return row?.timed ?? 0;
}
