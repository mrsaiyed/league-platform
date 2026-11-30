// Two admins tidying a league at once, on two real connections (step 2.230, T-780). A
// remove puts a row in the bin after checking that nothing live names it; an add makes
// something name a row after checking that it is not in the bin. Each holds the row first
// (the remove FOR NO KEY UPDATE, the add FOR SHARE), so one waits for the other and then
// reads what it committed. Each case holds the first command just after its T-780 lock,
// starts the second, proves the second waits on a lock the first holds ("did not race"
// otherwise), lets the first commit, and expects the second refused with its own code
// (each code has its words in the message files). Then 200 tries of both at once, with no
// hold: never both committed, never a deadlock.
//
// Covered here: a person in the bin and a roster place (people.remove_person against
// teams.add_to_roster), a division in the bin and a team put in it (leagues.remove_division
// against teams.create_team). Not yet: a team or a court in the bin and a published game
// (scheduling.publish_schedule), which needs a schedule draft made first.
import {
  addToRoster,
  createTeam,
  removeDivision,
  removePerson,
  type CommandDeps,
  type LeaguesTx,
  type PeopleTx,
  type TeamsTx,
} from '@srleagues/core';
import {
  accessStore,
  activityLogStore,
  commandTransaction,
  divisionsStore,
  jobsStore,
  leaguesStore,
  peopleStore,
  teamsStore,
  type PostgresDriver,
} from '@srleagues/database';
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

type AllTx = TeamsTx & PeopleTx & LeaguesTx;
type Scope = Parameters<typeof teamsStore>[0];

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

const stores = (scope: Scope): AllTx => ({
  jobs: jobsStore(scope),
  access: accessStore(scope),
  activity: activityLogStore(scope),
  teams: teamsStore(scope),
  people: peopleStore(scope),
  leagues: leaguesStore(scope),
  divisions: divisionsStore(scope),
});
const depsOf = (transaction: CommandDeps<AllTx>['transaction']): CommandDeps<AllTx> => ({
  transaction,
  events: [],
  log: () => {},
  now: () => 0,
});
const plain = depsOf(commandTransaction<AllTx>(db, stores));

/** The T-780 locks a command may be held after. */
type HeldLock = 'person-to-bin' | 'person-shared' | 'division-to-bin' | 'division-shared';

/** Commands run with these stop, once, right after they took the named T-780 lock. */
function heldAfter(lock: HeldLock) {
  let reached: () => void = () => {};
  const locked = new Promise<void>((resolve) => (reached = resolve));
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let held = false;
  const pause = async () => {
    if (held) return;
    held = true;
    reached();
    await gate;
  };
  const deps = depsOf(
    commandTransaction<AllTx>(db, (scope) => {
      const made = stores(scope);
      return {
        ...made,
        people: {
          ...made.people,
          lockToBin: async (id) => {
            await made.people.lockToBin(id);
            if (lock === 'person-to-bin') await pause();
          },
        },
        divisions: {
          ...made.divisions,
          lockToBin: async (id) => {
            await made.divisions.lockToBin(id);
            if (lock === 'division-to-bin') await pause();
          },
        },
        teams: {
          ...made.teams,
          lockPersonShared: async (id) => {
            const live = await made.teams.lockPersonShared(id);
            if (lock === 'person-shared') await pause();
            return live;
          },
          lockDivisionShared: async (id) => {
            const live = await made.teams.lockDivisionShared(id);
            if (lock === 'division-shared') await pause();
            return live;
          },
        },
      };
    }),
  );
  return { deps, locked, open };
}

/** A made-up league with a season, a team and a division in it, and its owner. */
async function league() {
  const id = await makeMadeUpLeague(`tidy-${fresh()}`);
  const facts = (
    await owner.query<{ season: string; owner: string }>(
      `select s.id as season, l.owner_account_id as owner
       from public.seasons s join public.leagues l on l.id = s.league_id
       where s.league_id = $1 limit 1`,
      [id],
    )
  ).rows[0]!;
  const team = (
    await owner.query<{ id: string }>(
      `insert into public.teams (league_id, season_id, slug, name, stats_visibility, lineage_id)
       values ($1, $2, $3, $4, 'everyone', public.uuid_v7()) returning id`,
      [id, facts.season, `team-${fresh()}`, `Made-up Team ${fresh()}`],
    )
  ).rows[0]!.id;
  return { id, season: facts.season, owner: facts.owner, team };
}
type League = Awaited<ReturnType<typeof league>>;

const newPerson = async (l: League) =>
  (
    await owner.query<{ id: string }>(
      `insert into public.people (league_id, first_name, last_name)
       values ($1, 'Made-up', $2) returning id`,
      [l.id, `Player${fresh()}`],
    )
  ).rows[0]!.id;
const newDivision = async (l: League) =>
  (
    await owner.query<{ id: string }>(
      `insert into public.divisions (league_id, season_id, name) values ($1, $2, $3) returning id`,
      [l.id, l.season, `Division ${fresh()}`],
    )
  ).rows[0]!.id;

const as = (l: League) => ({ leagueId: l.id, accountId: l.owner, requestId: randomUUID() });

type Pair = {
  readonly name: string;
  readonly make: (l: League) => Promise<string>;
  readonly remove: (l: League, id: string, deps: CommandDeps<AllTx>) => Promise<unknown>;
  readonly add: (l: League, id: string, deps: CommandDeps<AllTx>) => Promise<unknown>;
  readonly removeLock: HeldLock;
  readonly addLock: HeldLock;
  /** The remove's refusal when the add committed first. */
  readonly removeRefused: string;
  /** The add's refusal when the remove committed first. */
  readonly addRefused: string;
};

const pairs: readonly Pair[] = [
  {
    name: 'a person in the bin and a roster place',
    make: newPerson,
    remove: (l, personId, deps) => removePerson(as(l), { personId }, deps),
    add: (l, personId, deps) => addToRoster(as(l), { teamId: l.team, personId }, deps),
    removeLock: 'person-to-bin',
    addLock: 'person-shared',
    removeRefused: 'person-on-a-roster',
    addRefused: 'person-not-found',
  },
  {
    name: 'a division in the bin and a team put in it',
    make: newDivision,
    remove: (l, divisionId, deps) => removeDivision(as(l), { divisionId }, deps),
    add: (l, divisionId, deps) =>
      createTeam(
        as(l),
        {
          seasonId: l.season,
          name: `Made-up Team ${fresh()}`,
          shortName: `team-${fresh()}`,
          divisionId,
        },
        deps,
      ),
    removeLock: 'division-to-bin',
    addLock: 'division-shared',
    removeRefused: 'division-has-teams',
    addRefused: 'division-not-found',
  },
];

describe('two admins at the same moment (T-780)', () => {
  for (const pair of pairs) {
    for (const first of ['remove', 'add'] as const) {
      it(`${pair.name}: the ${first} holds the row, the other waits and is refused`, async () => {
        const l = await league();
        const id = await pair.make(l);
        const held = heldAfter(first === 'remove' ? pair.removeLock : pair.addLock);
        const run = (which: 'remove' | 'add', deps: CommandDeps<AllTx>) =>
          which === 'remove' ? pair.remove(l, id, deps) : pair.add(l, id, deps);
        const one = watched(run(first, held.deps));
        try {
          await held.locked;
          const two = watched(run(first === 'remove' ? 'add' : 'remove', plain));
          const met = await theTwoMet();
          expect(met && !two.settled, 'did not race: the second command did not wait').toBe(true);
          held.open();
          expect(await one.promise).toMatchObject({ ok: true });
          expect(await two.promise).toMatchObject({
            ok: false,
            error: { code: first === 'remove' ? pair.addRefused : pair.removeRefused },
          });
        } finally {
          held.open();
        }
      }, 120_000);
    }

    it(`${pair.name}: 200 tries at once, never both committed, no deadlock`, async () => {
      const l = await league();
      for (let tries = 0; tries < 200; tries += 1) {
        const id = await pair.make(l);
        const [removed, added] = await Promise.all([
          pair.remove(l, id, plain),
          pair.add(l, id, plain),
        ]);
        const committed = [removed, added].filter((r) => (r as { readonly ok: boolean }).ok).length;
        expect(committed, `try ${tries}: both committed`).toBeLessThan(2);
      }
    }, 600_000);
  }
});
