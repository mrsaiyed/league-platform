// Step 2.133 part 1 against the real database (O-10, 0039): the owner deletes a league
// that has been used. Only the owner; hidden at once from every read (the short-name
// lookup the public pages and members' pages use, the id lookup the API uses, and the
// permission check every command, a scorekeeper's included, makes first); our staff put
// it back within 30 days and everything is as it was; past 30 days by a clock the test
// controls, the nightly purge erases it whole and nothing of league B, in which something
// is binned and deleted-league-like rows exist first, so removing the purge's league
// filter makes this fail.
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import {
  deleteLeague,
  hasPermission,
  purgeDeletedLeague,
  restoreDeletedLeague,
  type BinTx,
  type CommandDeps,
  type LeaguesTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import { withTransaction } from '../db/with-transaction.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { removalTransaction } from '../league-making/removal-transaction.ts';
import { pgliteDriver } from '../migrations/index.ts';
import { eraseAccount } from '../queries/erase-account.ts';
import { leagueIsDeleted } from '../queries/league-is-deleted.ts';
import {
  freshSchema,
  newAccount,
  newGame,
  newLeague,
  newPerson,
  newRosterEntry,
  newSeason,
  newStage,
  newTeam,
  one,
  type MadeLeague,
} from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { binStore } from './bin-store.ts';
import { divisionsStore } from './divisions-store.ts';
import { jobsStore } from './jobs-store.ts';
import { leaguesStore } from './leagues-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let deps: CommandDeps<LeaguesTx>;
let binRun: ReturnType<typeof commandTransaction<BinTx>>;
let staffId: string;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  const transaction = commandTransaction(db, (scope) => ({
    jobs: jobsStore(scope),
    leagues: leaguesStore(scope),
    divisions: divisionsStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
  deps = { transaction, events: [], log: () => {}, now: () => 0 };
  binRun = commandTransaction<BinTx>(db, (scope) => ({
    jobs: jobsStore(scope),
    bin: binStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
  staffId = await newAccount(pglite);
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const day = 24 * 60 * 60 * 1000;
const as = (leagueId: string, accountId: string | null) => ({
  leagueId,
  accountId,
  requestId: 'r-delete',
});

/** A league that has been used: a season, a team, a person on its roster, a game. */
async function usedLeague() {
  const made = await newLeague(pglite);
  const seasonId = await newSeason(pglite, made.leagueId, made.defaultProgramId);
  const stageId = await newStage(pglite, made.leagueId, seasonId);
  const home = await newTeam(pglite, made.leagueId, seasonId);
  const away = await newTeam(pglite, made.leagueId, seasonId);
  const personId = await newPerson(pglite, made.leagueId);
  await newRosterEntry(pglite, made.leagueId, home, personId);
  await newGame(pglite, {
    leagueId: made.leagueId,
    seasonId,
    stageId,
    homeTeamId: home,
    awayTeamId: away,
  });
  // Something in the bin, an export with its file and a queued job: all the league's.
  await pglite.query(
    `insert into teams (league_id, season_id, name, slug, stats_visibility, deleted_at)
     values ($1, $2, 'Binned', $3, 'staff', now() - interval '40 days')`,
    [made.leagueId, seasonId, `binned-${made.leagueId.slice(-6)}`],
  );
  await pglite.query(
    `insert into exports (league_id, account_id, request_key, status, file_name, file,
       ready_at, expires_at)
     values ($1, $2, 'k-1', 'ready', 'made-up.zip', '\\x00'::bytea, now(), now() + interval '1 day')`,
    [made.leagueId, made.ownerId],
  );
  await pglite.query(
    `insert into jobs (league_id, type, ids) values ($1, 'bin.empty', '{}'::jsonb)`,
    [made.leagueId],
  );
  return { ...made, seasonId, personId };
}

const grant = (league: MadeLeague, role: string) =>
  newAccount(pglite).then(async (accountId) => {
    await pglite.query(
      `insert into role_grants (league_id, account_id, role) values ($1, $2, $3)`,
      [league.leagueId, accountId, role],
    );
    return accountId;
  });

const versionOf = async (leagueId: string) =>
  (await one<{ version: number }>(pglite, 'select version from leagues where id = $1', [leagueId]))
    .version;

/** Every table's rows of the league, as league_rows (0017, kept complete by a test) counts. */
async function rowsOf(leagueId: string): Promise<Record<string, number>> {
  const { rows } = await pglite.query<{ table_name: string; row_count: number }>(
    'select table_name, row_count::int as row_count from public.league_rows($1)',
    [leagueId],
  );
  return Object.fromEntries(rows.map((r) => [r.table_name, r.row_count]));
}

/** What the pages, the API and every command's permission check see of the league. */
async function seen(leagueId: string, slug: string, scorer: string) {
  const bySlug = await one<{ in_bin: boolean }>(
    pglite,
    'select in_bin from public.find_league_by_slug($1)',
    [slug],
  );
  const byId = await deps.transaction(as(leagueId, null), (tx) => tx.leagues.currentLeague());
  const scorerMay = await deps.transaction(as(leagueId, scorer), (tx) =>
    hasPermission(as(leagueId, scorer), tx, 'games.score'),
  );
  return { inBin: bySlug.in_bin, byId: byId !== undefined, scorerMay };
}

const slugOf = async (leagueId: string) =>
  (await one<{ slug: string }>(pglite, 'select slug from leagues where id = $1', [leagueId])).slug;

const backdate = (leagueId: string, days: number) =>
  pglite.query(`update leagues set deleted_at = now() - make_interval(days => $2) where id = $1`, [
    leagueId,
    days,
  ]);

const restoreAs = (leagueId: string, accountId: string, typedSlug: string) =>
  restoreDeletedLeague(
    as(leagueId, accountId),
    { typedSlug },
    {
      transaction: removalTransaction(pgliteDriver(pglite), [staffId]),
      events: [],
      log: () => {},
      now: () => 0,
    },
  );

const nightly = (leagueId: string, at: Date) =>
  binRun(as(leagueId, null), (tx) => purgeDeletedLeague(tx, at));

describe('leagues.delete: who may', () => {
  it('refuses an admin, a registrar, a scorekeeper and another league’s owner; the owner deletes', async () => {
    const league = await usedLeague();
    const other = await newLeague(pglite);
    const version = await versionOf(league.leagueId);
    for (const accountId of [
      await grant(league, 'admin'),
      await grant(league, 'registrar'),
      await grant(league, 'scorekeeper'),
      other.ownerId,
    ]) {
      const result = await deleteLeague(as(league.leagueId, accountId), { version }, deps);
      expect(result).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    }
    expect(await deleteLeague(as(league.leagueId, null), { version }, deps)).toMatchObject({
      ok: false,
    });
    const row = await one<{ deleted_at: string | null }>(
      pglite,
      'select deleted_at from leagues where id = $1',
      [league.leagueId],
    );
    expect(row.deleted_at).toBeNull();
    expect(
      await deleteLeague(as(league.leagueId, league.ownerId), { version }, deps),
    ).toMatchObject({ ok: true });
    const after = await one<{ deleted_by_account_id: string; deleted: boolean }>(
      pglite,
      'select deleted_by_account_id, deleted_at is not null as deleted from leagues where id = $1',
      [league.leagueId],
    );
    expect(after).toEqual({ deleted_by_account_id: league.ownerId, deleted: true });
  });

  it('refuses a version the person did not see', async () => {
    const league = await usedLeague();
    const version = await versionOf(league.leagueId);
    const result = await deleteLeague(
      as(league.leagueId, league.ownerId),
      { version: version + 1 },
      deps,
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'changed-since-read' } });
  });
});

describe('leagues.delete: hidden at once, restorable for 30 days', () => {
  it('hides it from every read, and our staff put it back as it was', async () => {
    const league = await usedLeague();
    const scorer = await grant(league, 'scorekeeper');
    const slug = await slugOf(league.leagueId);
    expect(await seen(league.leagueId, slug, scorer)).toEqual({
      inBin: false,
      byId: true,
      scorerMay: true,
    });
    const before = await rowsOf(league.leagueId);
    const version = await versionOf(league.leagueId);
    await deleteLeague(as(league.leagueId, league.ownerId), { version }, deps);
    expect(await seen(league.leagueId, slug, scorer)).toEqual({
      inBin: true,
      byId: false,
      scorerMay: false,
    });
    // The owner, deleted, holds nothing in it either: a second delete is refused.
    expect(
      await deleteLeague(as(league.leagueId, league.ownerId), { version: version + 1 }, deps),
    ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });

    // Not staff, a wrong short name: refused, nothing changed.
    expect(await restoreAs(league.leagueId, league.ownerId, slug)).toMatchObject({ ok: false });
    expect(await restoreAs(league.leagueId, staffId, `${slug}x`)).toMatchObject({
      ok: false,
      error: { code: 'short-name-differs' },
    });
    await backdate(league.leagueId, 29);
    expect(await restoreAs(league.leagueId, staffId, slug)).toMatchObject({ ok: true });
    expect(await seen(league.leagueId, slug, scorer)).toEqual({
      inBin: false,
      byId: true,
      scorerMay: true,
    });
    // Everything as it was, its log grown by the deletion only, and its jobs by the one
    // league-wide cache clear the restore queues (T-626: nothing else was unfinished).
    expect(await rowsOf(league.leagueId)).toEqual({
      ...before,
      'public.activity_log': (before['public.activity_log'] ?? 0) + 1,
      'public.jobs': (before['public.jobs'] ?? 0) + 1,
    });
    const log = await one<{ action: string; actor: string }>(
      pglite,
      `select action, actor_account_id::text as actor from platform.activity_log
       where removed_league_id = $1`,
      [league.leagueId],
    );
    expect(log).toEqual({ action: 'leagues.restore_deleted', actor: staffId });
    expect(await restoreAs(league.leagueId, staffId, slug)).toMatchObject({
      ok: false,
      error: { code: 'league-not-deleted' },
    });
  });

  it('ends an open offer to hand it over, so a restore brings none back (T-715)', async () => {
    const league = await usedLeague();
    const admin = await grant(league, 'admin');
    await pglite.query(
      `update leagues set ownership_offered_to_account_id = $2, ownership_offered_at = now(),
         ownership_offer_owner_stays_admin = true where id = $1`,
      [league.leagueId, admin],
    );
    const version = await versionOf(league.leagueId);
    expect(
      await deleteLeague(as(league.leagueId, league.ownerId), { version }, deps),
    ).toMatchObject({ ok: true });
    expect(await restoreAs(league.leagueId, staffId, await slugOf(league.leagueId))).toMatchObject({
      ok: true,
    });
    const { rows } = await pglite.query<{ to: string | null; at: string | null }>(
      `select ownership_offered_to_account_id as to, ownership_offered_at as at
       from leagues where id = $1`,
      [league.leagueId],
    );
    expect(rows).toEqual([{ to: null, at: null }]);
  });

  it('is too late to restore after 30 days', async () => {
    const league = await usedLeague();
    await deleteLeague(
      as(league.leagueId, league.ownerId),
      { version: await versionOf(league.leagueId) },
      deps,
    );
    await backdate(league.leagueId, 31);
    expect(await restoreAs(league.leagueId, staffId, await slugOf(league.leagueId))).toMatchObject({
      ok: false,
      error: { code: 'too-late' },
    });
  });
});

describe('the nightly purge of a deleted league', () => {
  it('leaves it until 30 days are over, then erases it whole and nothing of league B', async () => {
    const a = await usedLeague();
    // League B is in use, with something in its bin: the purge of A leaves every row of it.
    const b = await usedLeague();
    const aBefore = await rowsOf(a.leagueId);
    const bBefore = await rowsOf(b.leagueId);
    // Something was there, so "nothing left" below means the purge erased it.
    expect(aBefore['public.games']).toBe(1);
    expect(aBefore['public.teams']).toBe(3);
    expect(aBefore['public.exports']).toBe(1);
    await deleteLeague(as(a.leagueId, a.ownerId), { version: await versionOf(a.leagueId) }, deps);
    const now = new Date();

    await backdate(a.leagueId, 29);
    expect(await nightly(a.leagueId, now)).toBe(false);
    // A clock that says 31 days later does not purge sooner than the database's own 30.
    expect(await nightly(a.leagueId, new Date(now.getTime() + 31 * day))).toBe(false);
    expect(await rowsOf(a.leagueId)).not.toEqual({});

    await backdate(a.leagueId, 31);
    // A cutoff before the deletion leaves it too.
    expect(await nightly(a.leagueId, new Date(now.getTime() - 40 * day))).toBe(false);
    expect(await nightly(a.leagueId, now)).toBe(true);
    const left = await rowsOf(a.leagueId);
    expect(Object.values(left).every((count) => count === 0)).toBe(true);
    const gone = await pglite.query('select 1 from leagues where id = $1', [a.leagueId]);
    expect(gone.rows).toHaveLength(0);
    // The owner's account stays (O-10); the platform log keeps the entry, by nobody.
    const owner = await pglite.query('select 1 from accounts where id = $1', [a.ownerId]);
    expect(owner.rows).toHaveLength(1);
    const entry = await one<{ action: string; actor: string | null }>(
      pglite,
      `select action, actor_account_id::text as actor from platform.activity_log
       where removed_league_id = $1`,
      [a.leagueId],
    );
    expect(entry).toEqual({ action: 'leagues.purge_deleted', actor: null });
    // League B, in use and with things in its bin, keeps every row; a second night finds
    // nothing of A.
    expect(await rowsOf(b.leagueId)).toEqual(bBefore);
    expect(await nightly(a.leagueId, now)).toBe(false);
    expect(await nightly(b.leagueId, now)).toBe(false);
  });

  it('leaves a league that was never deleted, however old', async () => {
    const league = await usedLeague();
    expect(await nightly(league.leagueId, new Date(Date.now() + 400 * day))).toBe(false);
    expect((await rowsOf(league.leagueId))['public.teams']).toBe(3);
  });
});

describe('restoring queues the unfinished work again (T-626 as rewritten)', () => {
  /** A deleted league whose jobs did nothing: one unfinished piece of each kind, one done. */
  async function deletedWithWork() {
    const league = await usedLeague();
    const id = league.leagueId;
    const invite = async (email: string) =>
      (
        await one<{ id: string }>(
          pglite,
          `insert into invitations (league_id, email, role, token_hash, expires_at)
           values ($1, $2, 'scorekeeper', repeat(md5($2), 2), now() + interval '7 days') returning id::text as id`,
          [id, email],
        )
      ).id;
    const unsent = await invite(`unsent-${id.slice(-6)}@example.test`);
    const sent = await invite(`sent-${id.slice(-6)}@example.test`);
    const preparing = (
      await one<{ id: string }>(
        pglite,
        `insert into exports (league_id, account_id, request_key, status)
         values ($1, $2, 'k-2', 'preparing') returning id::text as id`,
        [id, league.ownerId],
      )
    ).id;
    const reading = (
      await one<{ id: string }>(
        pglite,
        `insert into imports (league_id, season_id, kind, status, account_id)
         values ($1, $2, 'fixtures', 'reading', $3) returning id::text as id`,
        [id, league.seasonId, league.ownerId],
      )
    ).id;
    // The sent invitation's email went before the deletion.
    await pglite.query(
      `insert into jobs (league_id, type, ids, state, finished_at)
       values ($1, 'email.send', jsonb_build_object('invitationId', $2::text), 'done',
               now() - interval '1 day')`,
      [id, sent],
    );
    // A schedule generation request still waiting in the season's draft (step 2.74 fix 2),
    // and in a second season a request already done, which is not generated again.
    const generation = { seasonId: league.seasonId, generationId: randomUUID() };
    const doneSeason = await newSeason(pglite, id, league.defaultProgramId);
    for (const [seasonId, request] of [
      [league.seasonId, { id: generation.generationId, status: 'waiting' }],
      [doneSeason, { id: randomUUID(), status: 'done' }],
    ] as const) {
      await pglite.query(
        `insert into schedule_drafts (league_id, season_id, changes) values ($1, $2, $3::jsonb)`,
        [id, seasonId, JSON.stringify({ version: 1, changes: [], generation: request })],
      );
    }
    const queuedBefore = [
      ['email.send', { invitationId: unsent }],
      ['exports.build', { exportId: preparing }],
      ['imports.run', { importId: reading }],
      ['cache.clear', {}],
      ['schedule.generate', generation],
    ] as const;
    for (const [type, ids] of queuedBefore) {
      await pglite.query(`insert into jobs (league_id, type, ids) values ($1, $2, $3::jsonb)`, [
        id,
        type,
        JSON.stringify(ids),
      ]);
    }
    await deleteLeague(as(id, league.ownerId), { version: await versionOf(id) }, deps);
    // The worker's wrap (T-627): the league is deleted, so each job does nothing and is done.
    expect(await withTransaction(db, { leagueId: id }, (scope) => leagueIsDeleted(scope))).toBe(
      true,
    );
    await pglite.query(
      `update jobs set state = 'done', finished_at = clock_timestamp()
       where league_id = $1 and state = 'waiting'`,
      [id],
    );
    return { league, unsent, preparing, reading, generation };
  }

  const waitingJobs = async (leagueId: string, type: string) =>
    (
      await pglite.query<{ ids: Record<string, string> }>(
        `select ids from jobs where league_id = $1 and type = $2 and state = 'waiting'`,
        [leagueId, type],
      )
    ).rows.map((r) => r.ids);

  const expected = (made: Awaited<ReturnType<typeof deletedWithWork>>) =>
    ({
      'email.send': [{ invitationId: made.unsent }],
      'exports.build': [{ exportId: made.preparing }],
      'imports.run': [{ importId: made.reading }],
      'cache.clear': [{}],
      'schedule.generate': [made.generation],
    }) as Record<string, readonly Record<string, string>[]>;

  it.each(['email.send', 'exports.build', 'imports.run', 'cache.clear', 'schedule.generate'])(
    '%s: nothing while deleted, queued again on the restore, and then run as for a live league',
    async (type) => {
      const made = await deletedWithWork();
      const id = made.league.leagueId;
      expect(await waitingJobs(id, type)).toEqual([]);
      const restored = await restoreAs(id, staffId, await slugOf(id));
      expect(restored).toMatchObject({
        ok: true,
        value: {
          requeued: {
            nothingToRedo: [expect.stringContaining('bin.empty: nothing to redo')],
          },
        },
      });
      // Exactly the unfinished piece: the invitation whose email went before is not sent again.
      expect(await waitingJobs(id, type)).toEqual(expected(made)[type]);
      // The worker now runs it: the league is no longer deleted.
      expect(await withTransaction(db, { leagueId: id }, (scope) => leagueIsDeleted(scope))).toBe(
        false,
      );
    },
  );

  it('does not queue an export or an import a second time while its job still waits (fix round 2)', async () => {
    const made = await deletedWithWork();
    const id = made.league.leagueId;
    // Each one's job was queued again by hand and still waits.
    for (const [type, ids] of [
      ['exports.build', { exportId: made.preparing }],
      ['imports.run', { importId: made.reading }],
    ] as const) {
      await pglite.query(`insert into jobs (league_id, type, ids) values ($1, $2, $3::jsonb)`, [
        id,
        type,
        JSON.stringify(ids),
      ]);
    }
    expect(await restoreAs(id, staffId, await slugOf(id))).toMatchObject({ ok: true });
    expect(await waitingJobs(id, 'exports.build')).toEqual([{ exportId: made.preparing }]);
    expect(await waitingJobs(id, 'imports.run')).toEqual([{ importId: made.reading }]);
    // The invitation, with no job waiting, is still queued again.
    expect(await waitingJobs(id, 'email.send')).toEqual([{ invitationId: made.unsent }]);
  });

  it('does not queue a waiting schedule generation again while its job waits or pg-boss holds it (step 2.74 fix 2)', async () => {
    for (const state of ['waiting', 'handed_over']) {
      const made = await deletedWithWork();
      const id = made.league.leagueId;
      await pglite.query(
        // A job pg-boss holds reads handed_over with its time, as the worker writes it.
        `insert into jobs (league_id, type, ids, state, finished_at)
         values ($1, $2, $3::jsonb, $4, case when $4 = 'handed_over' then now() end)`,
        [id, 'schedule.generate', JSON.stringify(made.generation), state],
      );
      expect(await restoreAs(id, staffId, await slugOf(id))).toMatchObject({ ok: true });
      const jobs = await pglite.query<{ state: string }>(
        `select state from jobs where league_id = $1 and type = 'schedule.generate' and state <> 'done'`,
        [id],
      );
      expect(jobs.rows, state).toEqual([{ state }]);
    }
  });

  it('does not queue a piece of work again while pg-boss holds its job (handed over, T-630)', async () => {
    const made = await deletedWithWork();
    const id = made.league.leagueId;
    // On staging and production a job row reads handed_over while pg-boss holds it.
    for (const [type, ids] of [
      ['email.send', { invitationId: made.unsent }],
      ['exports.build', { exportId: made.preparing }],
      ['imports.run', { importId: made.reading }],
    ] as const) {
      await pglite.query(
        `insert into jobs (league_id, type, ids, state, finished_at)
         values ($1, $2, $3::jsonb, 'handed_over', now())`,
        [id, type, JSON.stringify(ids)],
      );
    }
    expect(await restoreAs(id, staffId, await slugOf(id))).toMatchObject({ ok: true });
    for (const type of ['email.send', 'exports.build', 'imports.run']) {
      expect(await waitingJobs(id, type)).toEqual([]);
    }
  });

  it('queues nothing when the restore is refused (too late)', async () => {
    const made = await deletedWithWork();
    const id = made.league.leagueId;
    await backdate(id, 31);
    expect(await restoreAs(id, staffId, await slugOf(id))).toMatchObject({ ok: false });
    for (const type of [
      'email.send',
      'exports.build',
      'imports.run',
      'cache.clear',
      'schedule.generate',
    ]) {
      expect(await waitingJobs(id, type)).toEqual([]);
    }
  });
});

describe('erasing the account of an owner whose league is deleted (S-150)', () => {
  const erase = (accountId: string) =>
    withTransaction(db, { accountId }, (scope) => eraseAccount(scope));
  const deletedAtOf = async (leagueId: string) =>
    (
      await one<{ ended: boolean | null }>(
        pglite,
        `select deleted_at <= now() - interval '30 days' as ended from leagues where id = $1`,
        [leagueId],
      )
    ).ended;

  it('erases the account and ends the league’s 30 days: no restore, and the next night purges it', async () => {
    const league = await usedLeague();
    const id = league.leagueId;
    await deleteLeague(as(id, league.ownerId), { version: await versionOf(id) }, deps);
    expect(await deletedAtOf(id)).toBe(false);
    const deletedAt = await one<{ slug: string; real: string }>(
      pglite,
      `select slug, to_jsonb(deleted_at) #>> '{}' as real from leagues where id = $1`,
      [id],
    );
    expect(await erase(league.ownerId)).toBe('erased');
    const account = await one<{ email: string }>(
      pglite,
      'select email from accounts where id = $1',
      [league.ownerId],
    );
    expect(account.email).toBe(`${league.ownerId}@erased.invalid`);
    expect(await deletedAtOf(id)).toBe(true);
    expect(await restoreAs(id, staffId, await slugOf(id))).toMatchObject({
      ok: false,
      error: { code: 'too-late' },
    });
    expect(await nightly(id, new Date())).toBe(true);
    expect(Object.values(await rowsOf(id)).every((count) => count === 0)).toBe(true);
    // The platform log keeps the real time it was deleted, that this account's erasure
    // ended its 30 days (the account's id only), and then the purge (T-630).
    const entries = await pglite.query<{
      action: string;
      slug: string;
      actor: string | null;
      details: Record<string, unknown>;
    }>(
      `select action, league_slug as slug, actor_account_id::text as actor, details
       from platform.activity_log where removed_league_id = $1 order by at, created_at, id`,
      [id],
    );
    expect(entries.rows.map((row) => row.action)).toEqual([
      'leagues.erasure_ended_restore_window',
      'leagues.purge_deleted',
    ]);
    const [ended, purged] = entries.rows;
    expect(ended).toEqual({
      action: 'leagues.erasure_ended_restore_window',
      slug: deletedAt.slug,
      actor: league.ownerId,
      details: { deletedAt: deletedAt.real, erasedAccountId: league.ownerId },
    });
    // The purge's entry has the moved date, about 30 days before the real one.
    expect(
      Date.parse(String(purged?.details['deletedAt'])) < Date.parse(deletedAt.real) - 29 * day,
    ).toBe(true);
  });

  it('still refuses, changing nothing, while the owner also has a league that is not deleted', async () => {
    const deleted = await usedLeague();
    const kept = await newLeague(pglite);
    // Handed over as 0042 allows (O-7): an offer to a league-wide admin, then accepted.
    await pglite.query(
      `insert into role_grants (league_id, account_id, role) values ($1, $2, 'admin')`,
      [kept.leagueId, deleted.ownerId],
    );
    await pglite.query(
      `update leagues set ownership_offered_to_account_id = $2, ownership_offered_at = now(),
         ownership_offer_owner_stays_admin = false where id = $1`,
      [kept.leagueId, deleted.ownerId],
    );
    await pglite.query(
      `update leagues set owner_account_id = $2, ownership_offered_to_account_id = null,
         ownership_offered_at = null, ownership_offer_owner_stays_admin = null where id = $1`,
      [kept.leagueId, deleted.ownerId],
    );
    await deleteLeague(
      as(deleted.leagueId, deleted.ownerId),
      { version: await versionOf(deleted.leagueId) },
      deps,
    );
    expect(await erase(deleted.ownerId)).toBe('owns-a-league');
    // The deleted league's 30 days run on: our staff can still put it back.
    expect(await deletedAtOf(deleted.leagueId)).toBe(false);
    expect(
      await restoreAs(deleted.leagueId, staffId, await slugOf(deleted.leagueId)),
    ).toMatchObject({ ok: true });
  });
});

describe('a write in flight when the league is deleted (T-629)', () => {
  it('commits into the deleted league; its job does nothing; the purge takes it', async () => {
    const league = await usedLeague();
    const id = league.leagueId;
    await deleteLeague(as(id, league.ownerId), { version: await versionOf(id) }, deps);
    // A command's transaction that began before the deletion commits after it: its row and
    // its job land in the deleted league.
    await pglite.query(
      `insert into exports (league_id, account_id, request_key, status)
       values ($1, $2, 'k-late', 'preparing')`,
      [id, league.ownerId],
    );
    await pglite.query(
      `insert into jobs (league_id, type, ids) values ($1, 'cache.clear', '{}'::jsonb)`,
      [id],
    );
    // The worker's wrap (T-627) finds the league deleted, so the job does nothing.
    expect(await withTransaction(db, { leagueId: id }, (scope) => leagueIsDeleted(scope))).toBe(
      true,
    );
    await backdate(id, 31);
    expect(await nightly(id, new Date())).toBe(true);
    const left = await pglite.query(
      `select 1 from exports where league_id = $1 union all select 1 from jobs where league_id = $1`,
      [id],
    );
    expect(left.rows).toEqual([]);
  });
});
