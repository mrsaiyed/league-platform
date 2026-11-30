// The side a game keeps as a team (0043, T-770) on a real PostgreSQL: set once, never
// changed or cleared. The door refuses such a batch first and the save keeps a set mark;
// here the table itself refuses an update that would change or clear one, whoever sends it.
import type { PostgresDriver } from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appDatabase, fresh, makeMadeUpLeague, ownerSession } from './server.ts';

const db = appDatabase(1);
let owner: PostgresDriver;
let league: string;
let seasonId: string;
let stageId: string;
let home: string;
let away: string;

const first = async <T>(sql: string, values: unknown[] = []) => {
  const [row] = (await owner.query<T>(sql, values)).rows;
  if (row === undefined) throw new Error(`setup: no row from ${sql}`);
  return row;
};

beforeAll(async () => {
  league = await makeMadeUpLeague(`side-${fresh()}`);
  owner = await ownerSession();
  seasonId = (
    await first<{ id: string }>('select id from public.seasons where league_id = $1 limit 1', [
      league,
    ])
  ).id;
  stageId = (
    await first<{ id: string }>(
      `insert into public.stages (league_id, season_id, type, name)
       values ($1, $2, 'regular', 'Regular') returning id`,
      [league, seasonId],
    )
  ).id;
  const team = async (word: string) =>
    (
      await first<{ id: string }>(
        `insert into public.teams (league_id, season_id, name, slug, stats_visibility)
         values ($1, $2, $3, $4, 'staff') returning id`,
        [league, seasonId, `Made-up ${word}`, `made-up-${word.toLowerCase()}-${fresh()}`],
      )
    ).id;
  home = await team('Home');
  away = await team('Away');
}, 120_000);
afterAll(async () => {
  await owner.close();
  await db.close();
});

/** A made-up game with a saved state and the mark given. */
async function gameMarked(side: 'home' | 'away' | null): Promise<string> {
  const game = (
    await first<{ id: string }>(
      `insert into public.games (league_id, season_id, stage_id, home_team_id, away_team_id,
         status, capture_mode)
       values ($1, $2, $3, $4, $5, 'scheduled', 'live') returning id`,
      [league, seasonId, stageId, home, away],
    )
  ).id;
  await owner.query(
    `insert into public.game_states (league_id, game_id, seq, state, side_as_team)
     values ($1, $2, 1, '{"version": 1}'::jsonb, $3)`,
    [league, game, side],
  );
  return game;
}

const markOf = async (game: string) =>
  (
    await first<{ side_as_team: string | null }>(
      'select side_as_team from public.game_states where game_id = $1',
      [game],
    )
  ).side_as_team;
const setMark = (game: string, side: string | null) =>
  owner.query('update public.game_states set side_as_team = $1 where game_id = $2', [side, game]);

describe('the side kept as a team is set once (0043)', () => {
  it('refuses changing a set mark to the other side', async () => {
    const game = await gameMarked('away');
    await expect(setMark(game, 'home')).rejects.toThrow(/set once and never changed or cleared/);
    expect(await markOf(game)).toBe('away');
  });

  it('refuses clearing a set mark', async () => {
    const game = await gameMarked('away');
    await expect(setMark(game, null)).rejects.toThrow(/set once and never changed or cleared/);
    expect(await markOf(game)).toBe('away');
  });

  it('takes a save that leaves the mark as it is, and an empty mark set once', async () => {
    const game = await gameMarked(null);
    await setMark(game, 'home');
    await setMark(game, 'home');
    await owner.query('update public.game_states set seq = 2 where game_id = $1', [game]);
    expect(await markOf(game)).toBe('home');
  });
});
