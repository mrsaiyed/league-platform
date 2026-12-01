// Two saves of one team's logo at once, on two real connections (step 2.274, T-837).
// PGlite has one session, so only here can two saves meet. Each runs as the app runs it
// (core's setTeamLogo through app_login, the logos store's own queries). The first is held
// just after its logo is put (the transaction's lock on the team's logo is taken and kept
// until commit); the second is started, and the test proves it waits on a lock held by the
// first before letting the first commit. The second then replaces the first's logo: both
// saves succeed and the team keeps one logo, the second's. Without the lock the second
// would meet the one-per-team index and fail. A case whose second save did not wait fails
// by name ("did not race").
import { setTeamLogo, type CommandDeps, type LogosTx, type TeamsTx } from '@srleagues/core';
import {
  accessStore,
  activityLogStore,
  commandTransaction,
  jobsStore,
  logosStore,
  teamsStore,
  type PostgresDriver,
} from '@srleagues/database';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { madeUpPng } from '../../packages/database/src/stores/logo-png.test-helper.ts';
import { appDatabase, fresh, makeMadeUpLeague, ownerSession } from './server.ts';

type Tx = TeamsTx & LogosTx;
const db = appDatabase(2);
let owner: PostgresDriver;

beforeAll(async () => {
  owner = await ownerSession();
}, 120_000);
afterAll(async () => {
  await owner.close();
  await db.close();
});

/** True once exactly one other session waits on a lock held by exactly one; false after 10 s. */
async function theTwoMet(): Promise<boolean> {
  for (let tries = 0; tries < 100; tries += 1) {
    const row = await owner.query<{ waiting: number; held: number }>(
      `select pid as waiting, cardinality(pg_blocking_pids(pid)) as held
       from (select distinct l.pid from pg_locks l
             where not l.granted and l.pid <> pg_backend_pid()) w`,
    );
    const only = row.rows.length === 1 ? row.rows[0]! : undefined;
    if (only !== undefined && only.held === 1) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

function watched<T>(promise: Promise<T>) {
  const state = { settled: false, promise };
  promise.then(
    () => (state.settled = true),
    () => (state.settled = true),
  );
  return state;
}

const stores = (scope: Parameters<typeof teamsStore>[0]) => ({
  jobs: jobsStore(scope),
  access: accessStore(scope),
  activity: activityLogStore(scope),
  teams: teamsStore(scope),
  logos: logosStore(scope),
});
const depsOf = (transaction: CommandDeps<Tx>['transaction']): CommandDeps<Tx> => ({
  transaction,
  events: [],
  log: () => {},
  now: () => 0,
});
const plain = depsOf(commandTransaction<Tx>(db, stores));

/** Saves run with these stop, once, right after their logo is put (its lock still held). */
function heldAfterThePut() {
  let reached: () => void = () => {};
  const put = new Promise<void>((resolve) => (reached = resolve));
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let held = false;
  const deps = depsOf(
    commandTransaction<Tx>(db, (scope) => {
      const made = stores(scope);
      return {
        ...made,
        logos: {
          ...made.logos,
          put: async (logo) => {
            const id = await made.logos.put(logo);
            if (held) return id;
            held = true;
            reached();
            await gate;
            return id;
          },
        },
      };
    }),
  );
  return { deps, put, open };
}

/** A made-up league with one team and no logo. */
async function leagueWithTeam() {
  const league = await makeMadeUpLeague(`logo-${fresh()}`);
  const facts = (
    await owner.query<{ season: string; owner: string }>(
      `select s.id as season, l.owner_account_id as owner
       from public.seasons s join public.leagues l on l.id = s.league_id
       where s.league_id = $1 limit 1`,
      [league],
    )
  ).rows[0]!;
  const team = (
    await owner.query<{ id: string }>(
      `insert into public.teams (league_id, season_id, slug, name, stats_visibility, lineage_id)
       values ($1, $2, $3, $4, 'everyone', public.uuid_v7()) returning id`,
      [league, facts.season, `team-${fresh()}`, `Made-up Team ${fresh()}`],
    )
  ).rows[0]!.id;
  return { league, owner: facts.owner, team };
}

const as = (leagueId: string, accountId: string) => ({
  leagueId,
  accountId,
  requestId: randomUUID(),
});

describe("two saves of one team's logo at once (T-837)", () => {
  it('the first holds the lock: the second waits, then replaces it; one logo is kept', async () => {
    const t = await leagueWithTeam();
    const { deps, put, open } = heldAfterThePut();
    const one = watched(
      setTeamLogo(as(t.league, t.owner), { teamId: t.team, png: madeUpPng(8, 8) }, deps),
    );
    let second: unknown;
    try {
      await put;
      const two = watched(
        setTeamLogo(as(t.league, t.owner), { teamId: t.team, png: madeUpPng(16, 16) }, plain),
      );
      const met = await theTwoMet();
      expect(met && !two.settled, 'did not race: the second save did not wait').toBe(true);
      open();
      expect(await one.promise).toMatchObject({ ok: true });
      second = await two.promise;
      expect(second).toMatchObject({ ok: true });
    } finally {
      open();
    }
    const kept = await owner.query<{ id: string; width: number }>(
      'select id, width from public.logos where league_id = $1 and team_id = $2',
      [t.league, t.team],
    );
    expect(kept.rows).toHaveLength(1);
    expect(second).toMatchObject({ value: { logoId: kept.rows[0]!.id } });
    expect(kept.rows[0]!.width).toBe(16);
  }, 120_000);
});
