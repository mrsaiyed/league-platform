// A transfer's marks (0044, step 2.259, S-218, S-219) on a real PostgreSQL: the table itself
// holds them, whoever sends the write. A walk-up's `added_by_transfer` is set once and never
// flipped (it decides S-136's rule for that person), never without its game, and a forfeit's
// old score sits on a forfeit only (the look's L-A, L-B, L-C).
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
  league = await makeMadeUpLeague(`marks-${fresh()}`);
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

const game = async (status: string, homeScore: number | null, awayScore: number | null) =>
  (
    await first<{ id: string }>(
      `insert into public.games (league_id, season_id, stage_id, home_team_id, away_team_id,
         status, home_score, away_score, capture_mode, finalized_at, format)
       values ($1, $2, $3, $4, $5, $6, $7, $8, 'final',
         case when $6 = 'forfeit' then now() end,
         case when $6 = 'forfeit' then '{"version": 1}'::jsonb end) returning id`,
      [league, seasonId, stageId, home, away, status, homeScore, awayScore],
    )
  ).id;
const person = async () =>
  (
    await first<{ id: string }>(
      `insert into public.people (league_id, first_name, last_name)
       values ($1, 'Made-up', $2) returning id`,
      [league, `Walkup${fresh()}`],
    )
  ).id;
/** A walk-up place on the home team, added at `gameId` (or at no game), with the mark given. */
const place = async (gameId: string | null, byTransfer: boolean) =>
  owner.query<{ id: string }>(
    `insert into public.roster_entries (league_id, team_id, person_id, role, sort,
       added_at_game_id, added_by_transfer)
     values ($1, $2, $3, 'player', 0, $4, $5) returning id`,
    [league, home, await person(), gameId, byTransfer],
  );
const markOf = async (id: string) =>
  (
    await first<{ added_by_transfer: boolean }>(
      'select added_by_transfer from public.roster_entries where id = $1',
      [id],
    )
  ).added_by_transfer;

describe("a transfer's marks are held by the table (0044)", () => {
  it('refuses flipping a scorer-table place to a transfer place, and back (L-A)', async () => {
    const at = await game('scheduled', null, null);
    const table = (await place(at, false)).rows[0]!.id;
    await expect(
      owner.query('update public.roster_entries set added_by_transfer = true where id = $1', [
        table,
      ]),
    ).rejects.toThrow(/roster_entries\.added_by_transfer cannot be changed/);
    expect(await markOf(table)).toBe(false);
    const transferred = (await place(at, true)).rows[0]!.id;
    await expect(
      owner.query('update public.roster_entries set added_by_transfer = false where id = $1', [
        transferred,
      ]),
    ).rejects.toThrow(/roster_entries\.added_by_transfer cannot be changed/);
    expect(await markOf(transferred)).toBe(true);
    // Another column of the place still changes.
    await owner.query("update public.roster_entries set jersey_number = '7' where id = $1", [
      transferred,
    ]);
  });

  it('refuses a transfer mark with no game (L-B)', async () => {
    await expect(place(null, true)).rejects.toThrow(/roster_entries_added_by_transfer_has_game/);
    await place(null, false);
  });

  it('refuses an old score on a game that is not a forfeit (L-C)', async () => {
    const scheduled = await game('scheduled', null, null);
    await expect(
      owner.query(
        `update public.games set forfeit_old_home_score = 50, forfeit_old_away_score = 48
         where id = $1`,
        [scheduled],
      ),
    ).rejects.toThrow(/games_forfeit_old_score_on_forfeit/);
    const forfeit = await game('forfeit', 0, 20);
    await owner.query(
      `update public.games set forfeit_old_home_score = 50, forfeit_old_away_score = 48
       where id = $1`,
      [forfeit],
    );
    expect(
      await first('select forfeit_old_home_score as h from public.games where id = $1', [forfeit]),
    ).toEqual({ h: 50 });
  });
});
