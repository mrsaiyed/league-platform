// Step 2.233 against the real database: the side a game keeps as a team (T-771), read
// alone, and never another league's game's.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTransaction } from '../db/with-transaction.ts';
import { openTwoLeagues, type TwoLeagues } from '../isolation/two-leagues.test-helper.ts';
import { findGameSideAsTeam } from './find-game-side-as-team.ts';

let leagues: TwoLeagues;
beforeAll(async () => {
  leagues = await openTwoLeagues();
});
afterAll(async () => {
  await leagues.close();
});

const sideIn = (leagueId: string, gameId: string) =>
  withTransaction(leagues.db, { leagueId }, (scope) => findGameSideAsTeam(scope, gameId));

describe('findGameSideAsTeam', () => {
  it('reads the mark of the scope’s game only', async () => {
    const { a, b, pglite } = leagues;
    expect(await sideIn(a.leagueId, a.gameId)).toBeUndefined();
    await pglite.query(`update game_states set side_as_team = 'home' where game_id in ($1, $2)`, [
      a.gameId,
      b.gameId,
    ]);
    expect(await sideIn(a.leagueId, a.gameId)).toBe('home');
    expect(await sideIn(a.leagueId, b.gameId)).toBeUndefined();
  });
});
