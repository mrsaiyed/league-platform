// Step 2.136 part 1's done test on PGlite only (T-201): our staff suspend a league with a
// reason and lift it (back to draft, U-9), and take back a short name (S-269), each
// through the real store in a transaction of the tables' owner, each writing its entry in
// the security log (0051), which is kept a year. Only our staff may; another league is
// never touched; app_user cannot read the log.
import { PGlite } from '@electric-sql/pglite';
import {
  clearLeagueOnStatusChanged,
  liftSuspension,
  mayOpenLeague,
  suspendLeague,
  takeBackShortName,
  type CommandContext,
  type CommandDeps,
  type StaffLeagueTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pgliteDriver } from '../migrations/pglite-driver.ts';
import { freshSchema, newAccount, newLeague, one, unique } from '../schema/schema.test-helper.ts';
import { staffTransaction } from './staff-transaction.ts';

let pglite: PGlite;
let staffId: string;
let deps: CommandDeps<StaffLeagueTx>;
beforeAll(async () => {
  pglite = await freshSchema();
  staffId = await newAccount(pglite);
  deps = {
    transaction: staffTransaction(pgliteDriver(pglite), [staffId]),
    events: [clearLeagueOnStatusChanged],
    log: () => {},
    now: () => Date.now(),
  };
});
afterAll(async () => {
  await pglite.close();
});

const as = (leagueId: string, accountId: string | null): CommandContext => ({
  leagueId,
  accountId,
  requestId: 'staff-league-test',
});

async function league(status = 'live') {
  const made = await newLeague(pglite);
  await pglite.query('update leagues set status = $1 where id = $2', [status, made.leagueId]);
  return { ...made, ...(await row(made.leagueId)) };
}

const row = (id: string) =>
  one<{ slug: string; status: string; version: number }>(
    pglite,
    'select slug, status, version from leagues where id = $1',
    [id],
  );

const logOf = async (leagueId: string) =>
  (
    await pglite.query<{ kind: string; reason: string; actor: string; details: unknown }>(
      `select kind, reason, actor_account_id::text as actor, details
       from platform.security_log where about_league_id = $1 order by at, id`,
      [leagueId],
    )
  ).rows;

describe("our staff's league actions (step 2.136)", () => {
  it('suspend a league with a reason: hidden from the public, logged, its pages cleared, another league untouched', async () => {
    const a = await league();
    const b = await league();
    const bBefore = await row(b.leagueId);
    const outcome = await suspendLeague(
      as(a.leagueId, staffId),
      { typedSlug: a.slug, reason: 'Abuse reported twice' },
      deps,
    );
    expect(outcome).toMatchObject({ ok: true });
    const after = await row(a.leagueId);
    expect(after.status).toBe('suspended');
    expect(after.version).toBeGreaterThan(a.version);
    expect(mayOpenLeague('suspended', undefined)).toBe(false);
    expect(await logOf(a.leagueId)).toEqual([
      {
        kind: 'league.suspended',
        reason: 'Abuse reported twice',
        actor: staffId,
        details: { from: 'live' },
      },
    ]);
    const jobs = await pglite.query<{ league_id: string }>(
      "select league_id from jobs where type = 'cache.clear' and league_id in ($1, $2)",
      [a.leagueId, b.leagueId],
    );
    expect(jobs.rows).toEqual([{ league_id: a.leagueId }]);
    expect(await row(b.leagueId)).toEqual(bBefore);
    expect(await logOf(b.leagueId)).toEqual([]);

    const lifted = await liftSuspension(
      as(a.leagueId, staffId),
      { typedSlug: a.slug, reason: 'Resolved with the organizer' },
      deps,
    );
    expect(lifted).toMatchObject({ ok: true });
    expect((await row(a.leagueId)).status).toBe('draft');
    expect((await logOf(a.leagueId)).map((e) => e.kind)).toEqual([
      'league.suspended',
      'league.suspension_lifted',
    ]);
  });

  it("refuses the league's owner and an account that is not our staff, with nothing written", async () => {
    const a = await league();
    const stranger = await newAccount(pglite);
    for (const who of [a.ownerId, stranger, null]) {
      expect(
        await suspendLeague(as(a.leagueId, who), { typedSlug: a.slug, reason: 'x' }, deps),
      ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
      expect(
        await takeBackShortName(
          as(a.leagueId, who),
          { typedSlug: a.slug, newSlug: unique('taken-back'), reason: 'x' },
          deps,
        ),
      ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    }
    expect(await row(a.leagueId)).toMatchObject({ status: 'live', slug: a.slug });
    expect(await logOf(a.leagueId)).toEqual([]);
  });

  it("acts only on the context's league: another league's short name typed in it is refused", async () => {
    const a = await league();
    const b = await league();
    expect(
      await suspendLeague(as(a.leagueId, staffId), { typedSlug: b.slug, reason: 'x' }, deps),
    ).toMatchObject({ error: { code: 'short-name-differs' } });
    expect((await row(a.leagueId)).status).toBe('live');
    expect((await row(b.leagueId)).status).toBe('live');
  });

  it('take back a short name: no forward is kept, and the old name is free for another league at once', async () => {
    const a = await league();
    const b = await league();
    const newSlug = unique('taken-back');
    expect(
      await takeBackShortName(
        as(a.leagueId, staffId),
        { typedSlug: a.slug, newSlug: b.slug, reason: 'Impersonation' },
        deps,
      ),
    ).toMatchObject({ error: { code: 'short-name-taken' } });
    expect(
      await takeBackShortName(
        as(a.leagueId, staffId),
        { typedSlug: a.slug, newSlug, reason: 'Impersonation' },
        deps,
      ),
    ).toMatchObject({ ok: true });
    expect((await row(a.leagueId)).slug).toBe(newSlug);
    const forwards = await pglite.query('select 1 from league_slug_history where league_id = $1', [
      a.leagueId,
    ]);
    expect(forwards.rows).toEqual([]);
    await pglite.query('update leagues set slug = $1 where id = $2', [a.slug, b.leagueId]);
    expect((await row(b.leagueId)).slug).toBe(a.slug);
    expect(await logOf(a.leagueId)).toEqual([
      expect.objectContaining({
        kind: 'league.short_name_taken_back',
        details: { from: a.slug, to: newSlug },
      }),
    ]);
  });
});

describe("a taken-back name and the league's own log (step 2.136 fix 1)", () => {
  const activityOf = async (leagueId: string) =>
    (
      await pglite.query<{ action: string; actor: string | null; details: unknown }>(
        `select action, actor_account_id::text as actor, details from activity_log
         where league_id = $1 and action like 'leagues.%' order by at, id`,
        [leagueId],
      )
    ).rows;

  it('keeps the name from this league only, and says each action in its own log without the reason', async () => {
    const a = await league();
    const b = await league();
    const newSlug = unique('given');
    await takeBackShortName(
      as(a.leagueId, staffId),
      { typedSlug: a.slug, newSlug, reason: 'Impersonation' },
      deps,
    );
    // The league's owner cannot rename it back (0051 keeps it from this league)...
    await expect(
      pglite.query('update leagues set slug = $1 where id = $2', [a.slug, a.leagueId]),
    ).rejects.toMatchObject({ constraint: 'leagues_slug_withheld' });
    // ...another league may take it, and that league's own names are not touched.
    await pglite.query('update leagues set slug = $1 where id = $2', [a.slug, b.leagueId]);
    expect((await row(b.leagueId)).slug).toBe(a.slug);
    await suspendLeague(
      as(a.leagueId, staffId),
      { typedSlug: newSlug, reason: 'Secret why' },
      deps,
    );
    await liftSuspension(
      as(a.leagueId, staffId),
      { typedSlug: newSlug, reason: 'Secret why' },
      deps,
    );
    expect(await activityOf(a.leagueId)).toEqual([
      {
        action: 'leagues.take_back_short_name',
        actor: null,
        details: { name: a.slug, slug: newSlug },
      },
      { action: 'leagues.suspend', actor: null, details: {} },
      { action: 'leagues.lift_suspension', actor: null, details: {} },
    ]);
    expect(JSON.stringify(await activityOf(a.leagueId))).not.toContain('Secret why');
    expect(await activityOf(b.leagueId)).toEqual([]);
  });

  it('takes back a former name that still forwards: the forward goes and the name is free, but not to this league', async () => {
    const a = await league();
    const b = await league();
    const former = unique('former');
    const kept = unique('kept');
    await pglite.query(
      `insert into league_slug_history (league_id, old_slug, expires_at)
       values ($1, $2, now() + interval '1 year'), ($1, $3, now() + interval '1 year')`,
      [a.leagueId, former, kept],
    );
    expect(
      await takeBackShortName(
        as(a.leagueId, staffId),
        { typedSlug: former, reason: 'Impersonation' },
        deps,
      ),
    ).toMatchObject({ ok: true });
    expect((await row(a.leagueId)).slug).toBe(a.slug);
    const forwards = await pglite.query<{ old_slug: string }>(
      'select old_slug from league_slug_history where league_id = $1',
      [a.leagueId],
    );
    expect(forwards.rows).toEqual([{ old_slug: kept }]);
    await expect(
      pglite.query('update leagues set slug = $1 where id = $2', [former, a.leagueId]),
    ).rejects.toMatchObject({ constraint: 'leagues_slug_withheld' });
    await pglite.query('update leagues set slug = $1 where id = $2', [former, b.leagueId]);
    expect((await row(b.leagueId)).slug).toBe(former);
    expect(await logOf(a.leagueId)).toEqual([
      expect.objectContaining({
        kind: 'league.short_name_taken_back',
        details: { forward: former },
      }),
    ]);
    // A name that is neither the league's nor forwards to it is refused, as before.
    expect(
      await takeBackShortName(
        as(a.leagueId, staffId),
        { typedSlug: unique('never'), reason: 'Impersonation' },
        deps,
      ),
    ).toMatchObject({ error: { code: 'short-name-differs' } });
  });
  it('takes back the current name of a league that renamed x → w → x: its own forward from x goes too', async () => {
    const a = await league();
    const b = await league();
    const x = a.slug;
    const w = unique('away');
    const newSlug = unique('given');
    // Each owner's rename leaves a forward from the name it left (rename-league-slug).
    await pglite.query('update leagues set slug = $1 where id = $2', [w, a.leagueId]);
    await pglite.query(
      `insert into league_slug_history (league_id, old_slug, expires_at)
       values ($1, $2, now() + interval '1 year')`,
      [a.leagueId, x],
    );
    await pglite.query('update leagues set slug = $1 where id = $2', [x, a.leagueId]);
    await pglite.query(
      `insert into league_slug_history (league_id, old_slug, expires_at)
       values ($1, $2, now() + interval '1 year')`,
      [a.leagueId, w],
    );
    expect(
      await takeBackShortName(
        as(a.leagueId, staffId),
        { typedSlug: x, newSlug, reason: 'Impersonation' },
        deps,
      ),
    ).toMatchObject({ ok: true });
    expect((await row(a.leagueId)).slug).toBe(newSlug);
    const forwards = await pglite.query<{ old_slug: string }>(
      'select old_slug from league_slug_history where old_slug = $1',
      [x],
    );
    expect(forwards.rows).toEqual([]);
    await pglite.query('update leagues set slug = $1 where id = $2', [x, b.leagueId]);
    expect((await row(b.leagueId)).slug).toBe(x);
  });
});

describe('the security log (0051)', () => {
  it('is kept a year: never changed, not deleted while young, dated when written', async () => {
    const a = await league();
    await suspendLeague(as(a.leagueId, staffId), { typedSlug: a.slug, reason: 'r' }, deps);
    await expect(
      pglite.query("update platform.security_log set reason = 'other' where about_league_id = $1", [
        a.leagueId,
      ]),
    ).rejects.toMatchObject({ code: '23001' });
    await expect(
      pglite.query('delete from platform.security_log where about_league_id = $1', [a.leagueId]),
    ).rejects.toMatchObject({ code: '23001' });
    await pglite.query(
      `insert into platform.security_log (kind, actor_account_id, about_league_id, reason, at)
       values ('league.suspended', $1, $2, 'backdated', now() - interval '2 years')`,
      [staffId, a.leagueId],
    );
    expect((await logOf(a.leagueId)).map((e) => e.reason)).toEqual(['r', 'backdated']);
    const kept = await pglite.query<{ at_now: boolean }>(
      `select at > now() - interval '1 minute' as at_now from platform.security_log
       where reason = 'backdated'`,
    );
    expect(kept.rows).toEqual([{ at_now: true }]);
  });

  it('forgets only the rows older than a year', async () => {
    const a = await league();
    await pglite.exec('alter table platform.security_log disable trigger security_log_dated_now');
    await pglite.query(
      `insert into platform.security_log (kind, actor_account_id, about_league_id, reason, at)
       values ('league.suspended', $1, $2, 'old', now() - interval '366 days'),
              ('league.suspended', $1, $2, 'young', now() - interval '364 days')`,
      [staffId, a.leagueId],
    );
    await pglite.exec('alter table platform.security_log enable trigger security_log_dated_now');
    const forgot = await one<{ n: string }>(
      pglite,
      'select platform.forget_old_security_log()::text as n',
    );
    expect(forgot.n).toBe('1');
    expect((await logOf(a.leagueId)).map((e) => e.reason)).toEqual(['young']);
  });

  it('refuses a staff entry without a reason, and is out of app_user’s reach', async () => {
    const a = await league();
    await expect(
      pglite.query(
        `insert into platform.security_log (kind, actor_account_id, about_league_id)
         values ('league.suspended', $1, $2)`,
        [staffId, a.leagueId],
      ),
    ).rejects.toMatchObject({ constraint: 'security_log_staff_action_has_reason_and_league' });
    await pglite.exec('begin; set local role app_user');
    try {
      await expect(pglite.query('select 1 from platform.security_log')).rejects.toMatchObject({
        code: '42501',
      });
    } finally {
      await pglite.exec('rollback');
    }
  });
});
