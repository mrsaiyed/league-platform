// Step 2.233 against the real database: the season's final games with a side kept as a
// team (T-771), with that side's team, score and lines, and never another league's.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTransaction } from '../db/with-transaction.ts';
import { openTwoLeagues, type TwoLeagues } from '../isolation/two-leagues.test-helper.ts';
import { listSideAsTeamGames } from './list-side-as-team-games.ts';

let leagues: TwoLeagues;
beforeAll(async () => {
  leagues = await openTwoLeagues();
});
afterAll(async () => {
  await leagues.close();
});

const mark = (gameId: string, side: string | null) =>
  leagues.pglite.query('update game_states set side_as_team = $1 where game_id = $2', [
    side,
    gameId,
  ]);
const listedIn = (leagueId: string, seasonId: string) =>
  withTransaction(leagues.db, { leagueId }, (scope) => listSideAsTeamGames(scope, seasonId));

describe('listSideAsTeamGames', () => {
  it('lists a marked final game with its side’s team, score and lines, and no other', async () => {
    const { a, b, pglite } = leagues;
    expect(await listedIn(a.leagueId, a.seasonId)).toEqual([]);
    await mark(a.gameId, 'away');
    await mark(b.gameId, 'away');
    const [row, ...more] = await listedIn(a.leagueId, a.seasonId);
    expect(more).toEqual([]);
    const game = (
      await pglite.query<{ away_score: number | null }>(
        'select away_score from games where id = $1',
        [a.gameId],
      )
    ).rows[0];
    expect(row).toMatchObject({
      gameId: a.gameId,
      teamId: a.opponentId,
      side: 'away',
      score: game?.away_score ?? null,
    });
    expect(row?.state).toBeTypeOf('object');
    // Another league's game is never listed, even asked by its season.
    expect(await listedIn(a.leagueId, b.seasonId)).toEqual([]);
    await mark(a.gameId, null);
    await mark(b.gameId, null);
  });
});
