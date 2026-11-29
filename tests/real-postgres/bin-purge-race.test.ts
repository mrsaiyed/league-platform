// The bin's purge (0037, T-570) on two real connections, the step 2.91 review's M1 and
// M2. PGlite has one session and runs on the test's own clock, so only here can a
// restore meet the purge, and only here is the database's clock not the test's.
//
// M1: an admin restores a binned game while the night's purge runs. The restore takes the
// game's row first and commits once the purge waits on it: the purge must then leave the
// game, its scorekeeper and its scoring session.
// M2: a standings adjustment and a coin flip are binned by the database's clock, never the
// web server's, so a web clock 40 days behind or ahead removes nothing early.
import {
  binStandingsAdjustment,
  binStandingsCoinFlip,
  withTransaction,
  type PostgresDriver,
} from '@srleagues/database';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { appDatabase, fresh, makeMadeUpLeague, ownerSession } from './server.ts';

const db = appDatabase(2);
let owner: PostgresDriver;
let restoring: PostgresDriver;
let purging: PostgresDriver;
let league: string;
let ownerAccount: string;
let seasonId: string;
let home: string;
let away: string;
let stageId: string;

const first = async <T>(sql: string, values: unknown[] = []) =>
  (await owner.query<T>(sql, values)).rows[0]!;

beforeAll(async () => {
  league = await makeMadeUpLeague(`purge-${fresh()}`);
  owner = await ownerSession();
  restoring = await ownerSession();
  purging = await ownerSession();
  ownerAccount = (
    await first<{ id: string }>('select owner_account_id as id from public.leagues where id = $1', [
      league,
    ])
  ).id;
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
afterEach(() => {
  vi.useRealTimers();
});
afterAll(async () => {
  await purging.close();
  await restoring.close();
  await owner.close();
  await db.close();
});

/** A never-decided game 400 days in the bin, with a scorekeeper and a scoring session. */
async function binnedGame(): Promise<string> {
  const game = (
    await first<{ id: string }>(
      `insert into public.games (league_id, season_id, stage_id, home_team_id, away_team_id,
         status, capture_mode, deleted_at)
       values ($1, $2, $3, $4, $5, 'scheduled', 'final', now() - interval '400 days')
       returning id`,
      [league, seasonId, stageId, home, away],
    )
  ).id;
  await owner.query(
    'insert into public.game_assignments (league_id, game_id, account_id) values ($1, $2, $3)',
    [league, game, ownerAccount],
  );
  await owner.query(
    `insert into public.scoring_sessions (league_id, game_id, account_id, device_id, held_until)
     values ($1, $2, $3, 'made-up-device', now() - interval '399 days')`,
    [league, game, ownerAccount],
  );
  return game;
}

const countOf = async (table: string, game: string) =>
  (
    await first<{ n: number }>(
      `select count(*)::int as n from public.${table} where league_id = $1 and game_id = $2`,
      [league, game],
    )
  ).n;

/** True once some session waits for a row's transaction; false after 10 s of none. */
async function someoneWaitsForARow(): Promise<boolean> {
  for (let tries = 0; tries < 100; tries += 1) {
    const row = await owner.query<{ n: number }>(
      `select count(*)::int as n from pg_locks
       where locktype in ('transactionid', 'tuple') and not granted`,
    );
    if (row.rows[0]!.n > 0) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

/** The night's purge in the league, as the job's transaction runs it. */
async function purgeOpen(cutoff: string) {
  await purging.exec('begin');
  await purging.query("select set_config('app.league_id', $1, true)", [league]);
  return purging.query<{ adjustments: number; games: number }>(
    'select adjustments, games from public.purge_binned_games($1::timestamptz)',
    [cutoff],
  );
}

describe('the purge against a restore that commits meanwhile (2.91 review M1)', () => {
  it('leaves the restored game, its scorekeeper and its scoring session', async () => {
    const game = await binnedGame();
    await restoring.exec('begin');
    await restoring.query('update public.games set deleted_at = null where id = $1', [game]);
    const purged = purgeOpen(new Date().toISOString());
    expect(await someoneWaitsForARow()).toBe(true);
    await restoring.exec('commit');
    const counts = (await purged).rows[0]!;
    await purging.exec('commit');

    expect(counts.games).toBe(0);
    const row = await owner.query<{ deleted_at: Date | null }>(
      'select deleted_at from public.games where id = $1',
      [game],
    );
    expect(row.rows).toEqual([{ deleted_at: null }]);
    expect(await countOf('game_assignments', game)).toBe(1);
    expect(await countOf('scoring_sessions', game)).toBe(1);
  });

  it('still removes a binned game nobody restores, with its scorekeeper and session', async () => {
    const game = await binnedGame();
    const counts = (await purgeOpen(new Date().toISOString())).rows[0]!;
    await purging.exec('commit');
    expect(counts.games).toBe(1);
    expect((await owner.query('select 1 from public.games where id = $1', [game])).rows).toEqual(
      [],
    );
    expect(await countOf('game_assignments', game)).toBe(0);
    expect(await countOf('scoring_sessions', game)).toBe(0);
  });
});

describe("binning by the database's clock, not the web server's (2.91 review M2)", () => {
  const day = 24 * 60 * 60 * 1000;

  for (const [said, offsetDays] of [
    ['40 days behind', -40],
    ['40 days ahead', 40],
  ] as const) {
    it(`a web clock ${said} bins an adjustment and a coin flip as of now; nothing goes early`, async () => {
      const adjustment = (
        await first<{ id: string }>(
          `insert into public.standings_adjustments (league_id, season_id, team_id, points,
             reason, account_id)
           values ($1, $2, $3, 1, 'Made-up reason', $4) returning id`,
          [league, seasonId, home, ownerAccount],
        )
      ).id;
      const flip = (
        await first<{ id: string }>(
          `insert into public.standings_coin_flips (league_id, season_id, team_ids, method,
             account_id)
           values ($1, $2, array[$3, $4]::uuid[], 'by-hand', $5) returning id`,
          [league, seasonId, home, away, ownerAccount],
        )
      ).id;

      const webNow = Date.now() + offsetDays * day;
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(webNow);
      const context = { leagueId: league, accountId: ownerAccount, requestId: 'made-up' };
      await withTransaction(db, context, async (scope) => {
        expect(await binStandingsAdjustment(scope, seasonId, adjustment)).toBe(true);
        expect(await binStandingsCoinFlip(scope, seasonId, flip)).toBe(true);
      });
      vi.useRealTimers();

      // Both binned within a minute of the database's own now().
      for (const [table, id] of [
        ['standings_adjustments', adjustment],
        ['standings_coin_flips', flip],
      ] as const) {
        const row = await first<{ off: number }>(
          `select abs(extract(epoch from (deleted_at - now())))::float as off
           from public.${table} where id = $1`,
          [id],
        );
        expect(row.off).toBeLessThan(60);
      }

      // The night's purge with the web clock's cutoff (30 days before it) takes nothing.
      const counts = (await purgeOpen(new Date(webNow - 30 * day).toISOString())).rows[0]!;
      await purging.exec('commit');
      expect(counts.adjustments).toBe(0);
      const left = await first<{ n: number }>(
        'select count(*)::int as n from public.standings_adjustments where id = $1',
        [adjustment],
      );
      expect(left.n).toBe(1);
    });
  }
});
