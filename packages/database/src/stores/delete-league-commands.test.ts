// Step 2.133 part 1 against the real database (O-10, 0039): the owner deletes a league
// that has been used. Only the owner; hidden at once from every read (the short-name
// lookup the public pages and members' pages use, the id lookup the API uses, and the
// permission check every command, a scorekeeper's included, makes first); our staff put
// it back within 30 days and everything is as it was; past 30 days by a clock the test
// controls, the nightly purge erases it whole and nothing of league B, in which something
// is binned and deleted-league-like rows exist first, so removing the purge's league
// filter makes this fail.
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
import type { DatabaseHandle } from '../db/database-handle.ts';
import { removalTransaction } from '../league-making/removal-transaction.ts';
import { pgliteDriver } from '../migrations/index.ts';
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
    // Everything as it was, its log grown by the deletion only.
    expect(await rowsOf(league.leagueId)).toEqual({
      ...before,
      'public.activity_log': (before['public.activity_log'] ?? 0) + 1,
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
    const b = await usedLeague();
    const bBefore = await rowsOf(b.leagueId);
    await deleteLeague(as(a.leagueId, a.ownerId), { version: await versionOf(a.leagueId) }, deps);
    // B is deleted too, but only just: its 30 days are not over.
    await deleteLeague(as(b.leagueId, b.ownerId), { version: await versionOf(b.leagueId) }, deps);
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
    // League B, deleted too and with things in its bin, is exactly as it was but its
    // deletion's log line; a second night finds nothing of A.
    expect(await rowsOf(b.leagueId)).toEqual({
      ...bBefore,
      'public.activity_log': (bBefore['public.activity_log'] ?? 0) + 1,
    });
    expect(await nightly(a.leagueId, now)).toBe(false);
    expect(await nightly(b.leagueId, now)).toBe(false);
  });

  it('leaves a league that was never deleted, however old', async () => {
    const league = await usedLeague();
    expect(await nightly(league.leagueId, new Date(Date.now() + 400 * day))).toBe(false);
    expect((await rowsOf(league.leagueId))['public.teams']).toBe(3);
  });
});
