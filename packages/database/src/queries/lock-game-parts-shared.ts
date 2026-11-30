// T-780 (step 2.230): holds the two teams and the court a game of the scope's league names
// `FOR SHARE` until the transaction ends, teams before courts, each in id order, taken by a
// save that gives a game its place on the schedule back (restore_game, put_game_back)
// before it reads whether one of them is in the bin; see `lock-rows-shared.ts`. Only rows
// outside the bin are held, and only the team and court rows (`of`): the game's own row is
// not, so the tracker's game lock never meets this one. Nothing is held for a game that is
// not in the scope's league.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** The ids now held: the game's teams, then its court, those outside the bin. */
export async function lockGamePartsShared(
  scope: LeagueScope,
  gameId: string,
): Promise<readonly string[]> {
  const tx = transactionOf(scope);
  const teams = await tx
    .selectFrom('teams as t')
    .innerJoin('games as g', 'g.league_id', 't.league_id')
    .select('t.id')
    .where('t.league_id', '=', scope.leagueId)
    .where('g.id', '=', gameId)
    .where((eb) =>
      eb.or([eb('t.id', '=', eb.ref('g.home_team_id')), eb('t.id', '=', eb.ref('g.away_team_id'))]),
    )
    .where('t.deleted_at', 'is', null)
    .orderBy('t.id')
    .forShare(['t'])
    .execute();
  const courts = await tx
    .selectFrom('courts as c')
    .innerJoin('games as g', (join) =>
      join.onRef('g.league_id', '=', 'c.league_id').onRef('g.court_id', '=', 'c.id'),
    )
    .select('c.id')
    .where('c.league_id', '=', scope.leagueId)
    .where('g.id', '=', gameId)
    .where('c.deleted_at', 'is', null)
    .orderBy('c.id')
    .forShare(['c'])
    .execute();
  return [...teams, ...courts].map((row) => row.id);
}
