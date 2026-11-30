// Step 2.233 against the real database: the side a game keeps as a team (0043, T-770) is
// set once. A save sets an empty mark, never changes or clears a set one, and an update
// that would change or clear it is refused by the table itself.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTransaction } from '../db/with-transaction.ts';
import { openTwoLeagues, type TwoLeagues } from '../isolation/two-leagues.test-helper.ts';
import { saveGameState } from './save-game-state.ts';

let leagues: TwoLeagues;
beforeAll(async () => {
  leagues = await openTwoLeagues();
});
afterAll(async () => {
  await leagues.close();
});

const markOf = async (gameId: string) =>
  (
    await leagues.pglite.query<{ side_as_team: string | null }>(
      'select side_as_team from game_states where game_id = $1',
      [gameId],
    )
  ).rows[0]?.side_as_team;

describe('saveGameState and the side kept as a team', () => {
  it('sets an empty mark once, and keeps it through every later save', async () => {
    const { a, pglite } = leagues;
    const row = (
      await pglite.query<{ seq: number; state: unknown }>(
        'select seq, state from game_states where game_id = $1',
        [a.gameId],
      )
    ).rows[0];
    if (row === undefined) throw new Error('setup: the made-up game has no state');
    const save = (side?: 'home' | 'away') =>
      withTransaction(leagues.db, { leagueId: a.leagueId }, (scope) =>
        saveGameState(scope, a.gameId, row.seq, row.state, side),
      );
    expect(await markOf(a.gameId)).toBeNull();
    await save('away');
    expect(await markOf(a.gameId)).toBe('away');
    await save('home');
    expect(await markOf(a.gameId)).toBe('away');
    await save();
    expect(await markOf(a.gameId)).toBe('away');
  });

  it('refuses an update that changes or clears a set mark', async () => {
    const { b, pglite } = leagues;
    const set = (side: string | null) =>
      pglite.query('update game_states set side_as_team = $1 where game_id = $2', [side, b.gameId]);
    await set('home');
    await set('home');
    await expect(set('away')).rejects.toThrow(/set once/);
    await expect(set(null)).rejects.toThrow(/set once/);
    expect(await markOf(b.gameId)).toBe('home');
  });
});
