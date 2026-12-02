// Step 2.91 against the real database: the nightly timer's reads and writes (every
// league's id, one bin.empty job per league per night) and the bin's purge of games and
// standings adjustments (0037), with a clock the test controls. Each purge case first bins
// something in league B inside B's own fence, so removing the purge's league filter makes
// it fail (data audit 2.108, D-M1).
import type { PGlite } from '@electric-sql/pglite';
import {
  emptyBin,
  expirePastExports,
  nightlyBinEmptyJob,
  type BinTx,
  type ExportsTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { listLeagueIdsForNightly } from '../queries/list-league-ids-for-nightly.ts';
import { tidySignInStore } from '../sign-in/tidy-sign-in-store.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { binStore } from './bin-store.ts';
import { exportsStore } from './exports-store.ts';
import { jobsStore } from './jobs-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let run: ReturnType<typeof commandTransaction<BinTx>>;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  run = commandTransaction<BinTx>(db, (scope) => ({
    jobs: jobsStore(scope),
    bin: binStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const day = 24 * 60 * 60 * 1000;
const now = new Date('2026-06-30T12:00:00.000Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * day).toISOString();

async function league() {
  const made = await newLeague(pglite);
  const seasonId = await newSeason(pglite, made.leagueId, made.defaultProgramId);
  const stage = await one<{ id: string }>(
    pglite,
    `insert into stages (league_id, season_id, type, name) values ($1, $2, 'regular', 'Regular') returning id`,
    [made.leagueId, seasonId],
  );
  return { ...made, seasonId, stageId: stage.id };
}
type League = Awaited<ReturnType<typeof league>>;

let teamNumber = 0;
async function team(l: League, binnedDaysAgo: number | null = null) {
  teamNumber++;
  const row = await one<{ id: string }>(
    pglite,
    `insert into teams (league_id, season_id, name, slug, stats_visibility, deleted_at)
     values ($1, $2, $3, $4, 'staff', $5) returning id`,
    [
      l.leagueId,
      l.seasonId,
      `Team ${teamNumber}`,
      `team-${teamNumber}`,
      binnedDaysAgo === null ? null : daysAgo(binnedDaysAgo),
    ],
  );
  return row.id;
}

async function game(
  l: League,
  home: string,
  away: string,
  binnedDaysAgo: number,
  decided: 'final' | 'forfeit' | null = null,
) {
  const scores = decided === null ? '' : 'home_score, away_score, finalized_at, format,';
  const values =
    decided === null ? '' : `5, 4, now() - interval '400 days', '{"version": 1, "periods": 2}',`;
  const row = await one<{ id: string }>(
    pglite,
    `insert into games (league_id, season_id, stage_id, home_team_id, away_team_id, status,
       capture_mode, ${scores} deleted_at)
     values ($1, $2, $3, $4, $5, $6, 'final', ${values} $7) returning id`,
    [l.leagueId, l.seasonId, l.stageId, home, away, decided ?? 'scheduled', daysAgo(binnedDaysAgo)],
  );
  return row.id;
}

async function adjustment(
  l: League,
  teamId: string,
  binnedDaysAgo: number | null,
  gameId: string | null = null,
) {
  const row = await one<{ id: string }>(
    pglite,
    `insert into standings_adjustments (league_id, season_id, team_id, points, reason,
       account_id, game_id, deleted_at)
     values ($1, $2, $3, 1, 'Made-up reason', $4, $5, $6) returning id`,
    [
      l.leagueId,
      l.seasonId,
      teamId,
      l.ownerId,
      gameId,
      binnedDaysAgo === null ? null : daysAgo(binnedDaysAgo),
    ],
  );
  return row.id;
}

const exists = async (table: string, id: string) =>
  (await pglite.query(`select 1 from ${table} where id = $1`, [id])).rows.length === 1;

/** The nightly job's own step for one league: no account, the clock it was given. */
const nightly = (l: { leagueId: string }, at: Date) => {
  const context = { leagueId: l.leagueId, accountId: null, requestId: 'job-1' };
  return run(context, (tx) => emptyBin(tx, context, at));
};

describe('the nightly timer: one bin.empty job per league per night', () => {
  it('lists every league and queues each its job once, however often the night runs', async () => {
    const a = await league();
    const b = await league();
    const ids = await withTransaction(db, {}, (scope) => listLeagueIdsForNightly(scope));
    expect(ids).toEqual(expect.arrayContaining([a.leagueId, b.leagueId]));
    expect([...ids].sort()).toEqual(ids);

    const queue = (leagueId: string, at: Date) =>
      run({ leagueId, accountId: null, requestId: 'nightly' }, (tx) =>
        tx.jobs.enqueue(nightlyBinEmptyJob(leagueId, at)),
      );
    for (const at of [now, new Date(now.getTime() + 60_000)]) {
      await queue(a.leagueId, at);
      await queue(b.leagueId, at);
    }
    const jobsOf = async (leagueId: string) =>
      (
        await pglite.query<{ dedupe_key: string }>(
          `select dedupe_key from jobs where league_id = $1 and type = 'bin.empty'`,
          [leagueId],
        )
      ).rows.map((row) => row.dedupe_key);
    expect(await jobsOf(a.leagueId)).toEqual(['2026-06-30']);
    expect(await jobsOf(b.leagueId)).toEqual(['2026-06-30']);
    // The next night is a job of its own.
    await queue(a.leagueId, new Date(now.getTime() + day));
    expect((await jobsOf(a.leagueId)).sort()).toEqual(['2026-06-30', '2026-07-01']);
  });
});

describe('the bin: the nightly purge of games and adjustments', () => {
  it('removes a game 30 days in the bin, never a younger or decided one, in its own league only', async () => {
    const a = await league();
    const b = await league();
    const [h, v] = [await team(a), await team(a)];
    const old = await game(a, h, v, 31);
    const young = await game(a, h, v, 29);
    const final = await game(a, h, v, 400, 'final');
    const forfeit = await game(a, h, v, 400, 'forfeit');
    // History points at it: an adjustment overturning it, outside the bin.
    const overturned = await game(a, h, v, 400);
    await adjustment(a, h, null, overturned);
    // League B's old binned game, binned inside B's own fence.
    const [bh, bv] = [await team(b), await team(b)];
    const oldB = await game(b, bh, bv, 400);

    const counts = await nightly(a, now);
    expect(counts).toMatchObject({ games: 1 });
    expect(await exists('games', old)).toBe(false);
    expect(await exists('games', young)).toBe(true);
    expect(await exists('games', final)).toBe(true);
    expect(await exists('games', forfeit)).toBe(true);
    expect(await exists('games', overturned)).toBe(true);
    expect(await exists('games', oldB)).toBe(true);

    expect(await nightly(b, now)).toMatchObject({ games: 1 });
    expect(await exists('games', oldB)).toBe(false);
    // A second run does no harm.
    expect(await nightly(b, now)).toMatchObject({ games: 0 });
  });

  it('erases people-import previews past 24 hours, and every one once a person is purged (2.75 fix 1)', async () => {
    const a = await league();
    const preview = async (hoursAgo: number) =>
      (
        await one<{ id: string }>(
          pglite,
          `insert into imports (league_id, season_id, kind, status, account_id, report, created_at)
           values ($1, $2, 'people', 'ready', $3, $4, now() - make_interval(hours => $5))
           returning id`,
          [
            a.leagueId,
            a.seasonId,
            a.ownerId,
            JSON.stringify({ version: 1, rows: [{ lastName: 'Okonkwo-Lindqvist' }] }),
            hoursAgo,
          ],
        )
      ).id;
    const holds = async (id: string) =>
      (
        await one<{ report: string }>(
          pglite,
          'select report::text as report from imports where id = $1',
          [id],
        )
      ).report.includes('Okonkwo-Lindqvist');
    const old = await preview(25);
    const fresh = await preview(1);
    await nightly(a, now);
    expect(await holds(old)).toBe(false);
    expect(await holds(fresh)).toBe(true);
    await pglite.query(
      `insert into people (league_id, first_name, last_name, deleted_at) values ($1, 'Made', 'Up', $2)`,
      [a.leagueId, daysAgo(400)],
    );
    expect(await nightly(a, now)).toMatchObject({ people: 1 });
    expect(await holds(fresh)).toBe(false);
  });

  it('takes the teams and venue only a binned game kept, and leaves another league’s', async () => {
    const a = await league();
    const b = await league();
    const venueOf = async (l: League, binnedDaysAgo: number) =>
      (
        await one<{ id: string }>(
          pglite,
          `insert into venues (league_id, name, deleted_at) values ($1, $2, $3) returning id`,
          [l.leagueId, `Venue ${++teamNumber}`, daysAgo(binnedDaysAgo)],
        )
      ).id;
    const [h, v] = [await team(a, 31), await team(a, 31)];
    const venue = await venueOf(a, 31);
    const played = await game(a, h, v, 31);
    await pglite.query(`update games set venue_id = $2 where id = $1`, [played, venue]);
    const [bh, bv] = [await team(b, 400), await team(b, 400)];
    const venueB = await venueOf(b, 400);
    const gameB = await game(b, bh, bv, 400);
    await pglite.query(`update games set venue_id = $2 where id = $1`, [gameB, venueB]);

    expect(await nightly(a, now)).toMatchObject({ games: 1, teams: 2, venues: 1 });
    for (const [table, id] of [
      ['teams', h],
      ['teams', v],
      ['venues', venue],
    ] as const) {
      expect(await exists(table, id)).toBe(false);
    }
    for (const [table, id] of [
      ['games', gameB],
      ['teams', bh],
      ['teams', bv],
      ['venues', venueB],
    ] as const) {
      expect(await exists(table, id)).toBe(true);
    }
  });

  it('removes a standings adjustment 30 days in the bin, and only its own league’s', async () => {
    const a = await league();
    const b = await league();
    const teamA = await team(a);
    const old = await adjustment(a, teamA, 31);
    const young = await adjustment(a, teamA, 29);
    const kept = await adjustment(a, teamA, null);
    const oldB = await adjustment(b, await team(b), 400);

    expect(await nightly(a, now)).toMatchObject({ adjustments: 1 });
    expect(await exists('standings_adjustments', old)).toBe(false);
    expect(await exists('standings_adjustments', young)).toBe(true);
    expect(await exists('standings_adjustments', kept)).toBe(true);
    expect(await exists('standings_adjustments', oldB)).toBe(true);
  });

  it('keeps a binned game history points at: a play, a correction, a player line, a roster entry', async () => {
    const a = await league();
    const [h, v] = [await team(a), await team(a)];
    const played = await game(a, h, v, 400);
    await pglite.query(
      `insert into game_events (league_id, game_id, seq, command_id, type, payload, tapped_at)
       values ($1, $2, 1, gen_random_uuid(), 'start', '{}', now())`,
      [a.leagueId, played],
    );
    const corrected = await game(a, h, v, 400);
    await pglite.query(
      `insert into game_corrections (league_id, game_id, account_id, reason, before, after)
       values ($1, $2, $3, 'Wrong score', '{"version": 1}', '{"version": 1}')`,
      [a.leagueId, corrected, a.ownerId],
    );
    const person = async () =>
      (
        await one<{ id: string }>(
          pglite,
          `insert into people (league_id, first_name, last_name) values ($1, 'Made-up', $2)
           returning id`,
          [a.leagueId, `Player ${++teamNumber}`],
        )
      ).id;
    const lined = await game(a, h, v, 400);
    await pglite.query(
      `insert into player_game_stats (league_id, game_id, team_id, person_id, played, stats)
       values ($1, $2, $3, $4, true, '{"points": 2}')`,
      [a.leagueId, lined, h, await person()],
    );
    const rostered = await game(a, h, v, 400);
    await pglite.query(
      `insert into roster_entries (league_id, team_id, person_id, jersey_number, added_at_game_id)
       values ($1, $2, $3, '23', $4)`,
      [a.leagueId, h, await person(), rostered],
    );

    expect(await nightly(a, now)).toMatchObject({ games: 0 });
    for (const id of [played, corrected, lined, rostered]) {
      expect(await exists('games', id)).toBe(true);
    }
  });

  it("removes a purged game's scorekeepers, scoring session and live state with it", async () => {
    const a = await league();
    const [h, v] = [await team(a), await team(a)];
    const gone = await game(a, h, v, 400);
    const kept = await game(a, h, v, 29);
    for (const id of [gone, kept]) {
      await pglite.query(
        `insert into game_assignments (league_id, game_id, account_id) values ($1, $2, $3)`,
        [a.leagueId, id, a.ownerId],
      );
      await pglite.query(
        `insert into scoring_sessions (league_id, game_id, account_id, device_id, held_until)
         values ($1, $2, $3, 'made-up-device', now() - interval '1 day')`,
        [a.leagueId, id, a.ownerId],
      );
      await pglite.query(
        `insert into game_states (league_id, game_id, state) values ($1, $2, '{"version": 1}')`,
        [a.leagueId, id],
      );
    }
    const left = async (table: string, id: string) =>
      (
        await one<{ n: number }>(
          pglite,
          `select count(*)::int as n from ${table} where league_id = $1 and game_id = $2`,
          [a.leagueId, id],
        )
      ).n;

    expect(await nightly(a, now)).toMatchObject({ games: 1 });
    expect(await exists('games', gone)).toBe(false);
    for (const table of ['game_assignments', 'scoring_sessions', 'game_states']) {
      expect(await left(table, gone)).toBe(0);
      expect(await left(table, kept)).toBe(1);
    }
  });

  it('never removes early, whatever cutoff it is given', async () => {
    const a = await league();
    const [h, v] = [await team(a), await team(a)];
    const recent = await game(a, h, v, 0);
    await pglite.query(`update games set deleted_at = now() - interval '1 day' where id = $1`, [
      recent,
    ]);
    // A clock 60 days ahead would make yesterday's game old enough; the database says no.
    expect(await nightly(a, new Date(Date.now() + 60 * day))).toMatchObject({ games: 0 });
    expect(await exists('games', recent)).toBe(true);
  });
});

describe('sessions.tidy: the sign-in store, nightly', () => {
  it('forgets expired codes, ended locks, old counts and ended sessions, never a live one', async () => {
    // By the database's own clock (2.91 review L5): times are set from the real one.
    const at = new Date();
    const daysAgo = (days: number) => new Date(at.getTime() - days * day).toISOString();
    const session = (id: string, ended: boolean, lastActive: string) =>
      pglite.query(
        `insert into sign_in.sessions (session_id, user_id, device_label, signed_in_at,
           last_active_at, last_sign_in_at, access_token_hash, access_expires_at,
           refresh_token_hash, ended)
         values ($1, 'made-up-user', 'Phone', $3, $3, $3, $1 || '-a', $3, $1 || '-r', $2)`,
        [id, ended, lastActive],
      );
    await session('old-ended', true, daysAgo(2));
    await session('live-idle', false, daysAgo(2));
    await session('live', false, daysAgo(0));
    await pglite.query(
      `insert into sign_in.refresh_tokens (token_hash, session_id) values ('t-old', 'old-ended')`,
    );
    await pglite.query(
      `insert into sign_in.codes (email, expires_at, attempts_left) values
         ('gone@example.test', $1, 3), ('kept@example.test', $2, 3)`,
      [daysAgo(1), new Date(at.getTime() + 60_000).toISOString()],
    );
    await pglite.query(
      `insert into sign_in.guess_locks (scope, subject, locked_until, by_guess_id) values
         ('email', 'a', $1, '00000000-0000-4000-8000-000000000001'),
         ('email', 'b', $2, '00000000-0000-4000-8000-000000000002')`,
      [daysAgo(1), new Date(at.getTime() + 60_000).toISOString()],
    );
    await pglite.query(
      `insert into sign_in.code_requests (id, scope, subject, asked_at) values
         ('00000000-0000-4000-8000-000000000003', 'email', 'a', $1),
         ('00000000-0000-4000-8000-000000000004', 'email', 'a', $2)`,
      [daysAgo(2), new Date(at.getTime() - 60_000).toISOString()],
    );

    expect(await tidySignInStore(db)).toEqual({
      codes: 1,
      emailChanges: 0,
      proofs: 0,
      codeRequests: 1,
      guesses: 0,
      guessLocks: 1,
      sessions: 1,
    });
    const left = async (sqlText: string) =>
      (await pglite.query<{ k: string }>(sqlText)).rows.map((row) => row.k).sort();
    expect(await left(`select session_id as k from sign_in.sessions`)).toEqual([
      'live',
      'live-idle',
    ]);
    expect(await left(`select token_hash as k from sign_in.refresh_tokens`)).toEqual([]);
    expect(await left(`select email as k from sign_in.codes`)).toEqual(['kept@example.test']);
    expect(await left(`select subject as k from sign_in.guess_locks`)).toEqual(['b']);
    // A second run does no harm.
    expect((await tidySignInStore(db)).sessions).toBe(0);
  });
});

describe("the nightly job's export expiry (step 2.91, T-558, T-587)", () => {
  it("expires league A's exports past their 24 hours, keeps its newer one, leaves league B's", async () => {
    const a = await league();
    const b = await league();
    const exports = commandTransaction<ExportsTx>(db, (scope) => ({
      jobs: jobsStore(scope),
      exports: exportsStore(scope),
    }));
    const hour = 60 * 60 * 1000;
    // Never sooner than the database's own clock (2.91 review L5): times from the real one.
    const now = new Date();
    const ready = async (l: League, key: string, endsIn: number) =>
      one<{ id: string }>(
        pglite,
        `insert into exports (league_id, account_id, request_key, status, file_name, file,
           ready_at, expires_at)
         values ($1, $2, $3, 'ready', 'export.zip', '\\x504b', $4, $5) returning id`,
        [
          l.leagueId,
          l.ownerId,
          key,
          new Date(now.getTime() + endsIn - 24 * hour).toISOString(),
          new Date(now.getTime() + endsIn).toISOString(),
        ],
      );
    const aOld = await ready(a, 'old', -hour);
    const aNew = await ready(a, 'new', hour);
    const bOld = await ready(b, 'old', -hour);

    // What the bin.empty job runs after the bin, in A's fence, by the clock it is given.
    await exports({ leagueId: a.leagueId, accountId: null, requestId: 'nightly' }, (tx) =>
      expirePastExports(tx, now),
    );
    const state = async (id: string) =>
      one<{ status: string; file: boolean }>(
        pglite,
        `select status, file is not null as file from exports where id = $1`,
        [id],
      );
    expect(await state(aOld.id)).toEqual({ status: 'expired', file: false });
    expect(await state(aNew.id)).toEqual({ status: 'ready', file: true });
    expect(await state(bOld.id)).toEqual({ status: 'ready', file: true });

    // A worker clock 40 days ahead expires nothing early: the database's clock says no.
    await exports({ leagueId: a.leagueId, accountId: null, requestId: 'nightly' }, (tx) =>
      expirePastExports(tx, new Date(now.getTime() + 40 * day)),
    );
    expect(await state(aNew.id)).toEqual({ status: 'ready', file: true });
  });
});
