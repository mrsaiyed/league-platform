// Two additions to a roster one short of the season's largest size, on two real
// connections (step 2.138, S-41, T-741). PGlite has one session, so only here can two
// commands meet. Each runs as the app runs it (core's addToRoster through app_login, the
// teams store's own queries). The first is held just after it has taken the league row
// (TeamsStore.lockLeague, select ... for no key update) and before it counts the roster;
// the second is started, and the test proves it waits on that row (a lock not granted,
// held by the first) before letting the first commit. The second then counts the first's
// player and is refused. A case whose second command did not wait fails by name ("did not
// race"). The command takes no account row and no other lock before the league row, so
// two of them, or one and any save that takes the league row first, cannot wait on each
// other in turn.
import { addToRoster, type CommandDeps, type TeamsTx } from '@srleagues/core';
import {
  accessStore,
  activityLogStore,
  commandTransaction,
  jobsStore,
  teamsStore,
  type PostgresDriver,
} from '@srleagues/database';
import { defaultSeasonRules } from '@srleagues/contracts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appDatabase, fresh, makeMadeUpLeague, ownerSession } from './server.ts';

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
});
const depsOf = (transaction: CommandDeps<TeamsTx>['transaction']): CommandDeps<TeamsTx> => ({
  transaction,
  events: [],
  log: () => {},
  now: () => 0,
});
const plain = depsOf(commandTransaction<TeamsTx>(db, stores));

/** Commands run with these stop, once, right after they took the league row. */
function heldAfterTheLock() {
  let reached: () => void = () => {};
  const locked = new Promise<void>((resolve) => (reached = resolve));
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let held = false;
  const deps = depsOf(
    commandTransaction<TeamsTx>(db, (scope) => {
      const made = stores(scope);
      return {
        ...made,
        teams: {
          ...made.teams,
          lockLeague: async () => {
            await made.teams.lockLeague();
            if (held) return;
            held = true;
            reached();
            await gate;
          },
        },
      };
    }),
  );
  return { deps, locked, open };
}

/** A made-up league whose season allows `maxSize` players, a team one short of it, two people. */
async function teamOneShort(maxSize: number) {
  const league = await makeMadeUpLeague(`roster-${fresh()}`);
  const facts = (
    await owner.query<{ season: string; owner: string }>(
      `select s.id as season, l.owner_account_id as owner
       from public.seasons s join public.leagues l on l.id = s.league_id
       where s.league_id = $1 limit 1`,
      [league],
    )
  ).rows[0]!;
  const d = defaultSeasonRules();
  await owner.query('update public.seasons set rules = $2 where id = $1', [
    facts.season,
    JSON.stringify({ ...d, rosters: { ...d.rosters, maxSize } }),
  ]);
  const team = (
    await owner.query<{ id: string }>(
      `insert into public.teams (league_id, season_id, slug, name, stats_visibility, lineage_id)
       values ($1, $2, $3, $4, 'everyone', public.uuid_v7()) returning id`,
      [league, facts.season, `team-${fresh()}`, `Made-up Team ${fresh()}`],
    )
  ).rows[0]!.id;
  const person = async () =>
    (
      await owner.query<{ id: string }>(
        `insert into public.people (league_id, first_name, last_name)
         values ($1, 'Made-up', $2) returning id`,
        [league, `Player${fresh()}`],
      )
    ).rows[0]!.id;
  const already = await person();
  await owner.query(
    `insert into public.roster_entries (league_id, team_id, person_id, role, sort)
     values ($1, $2, $3, 'player', 0)`,
    [league, team, already],
  );
  return { league, owner: facts.owner, team, first: await person(), second: await person() };
}

const as = (leagueId: string, accountId: string) => ({
  leagueId,
  accountId,
  requestId: randomUUID(),
});

describe('two additions to a roster one short of full (S-41, T-741)', () => {
  it('the first holds the league row: the second waits, then counts it and is refused', async () => {
    const t = await teamOneShort(2);
    const { deps, locked, open } = heldAfterTheLock();
    const one = watched(
      addToRoster(as(t.league, t.owner), { teamId: t.team, personId: t.first }, deps),
    );
    try {
      await locked;
      const two = watched(
        addToRoster(as(t.league, t.owner), { teamId: t.team, personId: t.second }, plain),
      );
      const met = await theTwoMet();
      expect(met && !two.settled, 'did not race: the second addition did not wait').toBe(true);
      open();
      expect(await one.promise).toMatchObject({ ok: true });
      expect(await two.promise).toMatchObject({ ok: false, error: { code: 'roster-full' } });
    } finally {
      open();
    }
    const on = await owner.query<{ n: number }>(
      `select count(*)::int as n from public.roster_entries where team_id = $1 and left_on is null`,
      [t.team],
    );
    expect(on.rows[0]!.n).toBe(2);
  }, 120_000);
});
