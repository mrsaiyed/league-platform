// The cases of `npm run check:real-database` (step 2.208): the checks on step 2.93's line
// that need only a database, each one named, with its expected answer.
//
// What a run leaves behind, truthfully (fix round 1). A case marked `hostedSafe` runs as
// the app's own login (app_login, then `set local role app_user` and the league and
// account for the transaction only, as withTransaction does) on a connection of its own,
// every made-up row it needs made inside that transaction, which is rolled back: on a
// hosted database only those run, and nothing is committed (T-643). On this computer's
// throw-away PostgreSQL the other cases run too: they use the tables' owner (`usesOwner`),
// or rows another connection can see, so they COMMIT made-up leagues (`commits`, and
// `needsWorld`: the two leagues with a row in every league table, check-real-database-
// world.mjs). Every one of those is in the run's ledger and removed at the end; the last
// case names anything that could not be removed.
//
// The statements are written here, beside the script, as the tests in tests/real-postgres
// write theirs: this is a check of the database, never code the app runs (T-640).
import { randomBytes, randomUUID } from 'node:crypto';
import { createDatabase, listTeamsOfAccount, withTransaction } from '@srleagues/database';
import { committedCases } from './check-real-database-committed-cases.mjs';
import { gapOf } from './check-real-database-gaps.mjs';
import {
  codeOf,
  judge,
  notRun,
  plainTableName,
  thrown,
  withKnownGap,
} from './check-real-database-rules.mjs';
import {
  connectChecked as connect,
  learn,
  leftoverPrefix,
  makeEveryTableWorld,
  newLedger,
  removeCommitted,
  removeMarked,
  runMarker,
  runStopped,
  stopConnecting,
} from './check-real-database-world.mjs';
import * as words from './check-real-database.messages.mjs';

/** What a case does inside its transaction. */
function inside(session) {
  let mark = 0;
  const rows = async (text, params = []) => (await session.query(text, params)).rows;
  return {
    rows,
    one: async (text, params = []) => (await rows(text, params))[0] ?? {},
    /** The league and account for this transaction only; '' is none. */
    set: (league = '', account = '', local = true) =>
      rows(
        `select set_config('app.league_id', $1, ${local}), set_config('app.account_id', $2, ${local})`,
        [league, account],
      ),
    /** 'allowed', or the error code the statement was refused with; the transaction goes on. */
    async attempt(text, params = []) {
      mark += 1;
      await session.exec(`savepoint attempt_${mark}`);
      try {
        await session.query(text, params);
        await session.exec(`release savepoint attempt_${mark}`);
        return 'allowed';
      } catch (error) {
        await session.exec(`rollback to savepoint attempt_${mark}`);
        return codeOf(error);
      }
    },
  };
}

async function rolledBack(login, fn, { begin = 'begin', asApp = true } = {}) {
  const session = await connect(login);
  try {
    await session.exec(begin);
    if (asApp) await session.exec('set local role app_user');
    return await fn(inside(session), session);
  } finally {
    try {
      await session.exec('rollback');
    } finally {
      await session.close();
    }
  }
}

/** As the app: a made-up account (the sign-in path's own function) and an empty league. */
async function madeUpLeague(t, word, side, zone) {
  const { id: account } = await t.one('select public.account_for_sign_in($1, $2)::text as id', [
    `made-up-check-${word}-${side}`,
    `check-${word}-${side}@example.com`,
  ]);
  const league = randomUUID();
  await t.set(league, account);
  await t.rows(
    `insert into public.leagues (id, slug, name, time_zone, audience, listed, owner_account_id)
     values ($1, $2, $3, $4, 'adult', false, $5)`,
    [league, `check-${word}-${side}`, `Made-up check ${side}`, zone, account],
  );
  await t.set();
  return { league, account };
}

/** Two made-up leagues, each with a program, season, team, person, site and release. */
async function madeUpWorld(t, word) {
  const world = {};
  for (const [side, zone] of [
    ['a', 'Pacific/Kiritimati'],
    ['b', 'Pacific/Pago_Pago'],
  ]) {
    const { league, account } = await madeUpLeague(t, word, side, zone);
    await t.set(league, account);
    const { id: program } = await t.one(
      `insert into public.programs (league_id, slug, name, sport_key)
       values ($1, 'main', 'Main', 'basketball') returning id::text as id`,
      [league],
    );
    const { id: season } = await t.one(
      `insert into public.seasons (league_id, program_id, slug, name)
       values ($1, $2, 'made-up', 'Made-up season') returning id::text as id`,
      [league, program],
    );
    await t.rows(
      `insert into public.teams (league_id, season_id, slug, name, stats_visibility)
       values ($1, $2, 'made-up-team', 'Made-up team', 'everyone')`,
      [league, season],
    );
    const { id: person } = await t.one(
      `insert into public.people (league_id, first_name, last_name, birth_date)
       values ($1, 'Made-up', 'Checker', '2010-03-04') returning id::text as id`,
      [league],
    );
    const { id: site } = await t.one(
      `insert into public.sites (league_id, starting_design, design_draft)
       values ($1, 'neutral', '{"version": 1}') returning id::text as id`,
      [league],
    );
    const { id: release } = await t.one(
      `insert into public.site_releases (league_id, number, starting_design, design, published_by_account_id)
       values ($1, 1, 'neutral', '{"version": 1}', $2) returning id::text as id`,
      [league, account],
    );
    world[side] = { league, account, season, person, site, release };
  }
  await t.set();
  return world;
}

/** Every public table app_user may read that is fenced by league (leagues by its id). */
export async function leagueTables(app) {
  return rolledBack(app, async (t) =>
    (
      await t.rows(
        `select c.relname as name from pg_catalog.pg_class c
         where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
           and pg_catalog.has_table_privilege(c.oid, 'select')
           and (c.relname = 'leagues' or exists (
             select 1 from pg_catalog.pg_attribute a
             where a.attrelid = c.oid and a.attname = 'league_id' and not a.attisdropped))
         order by c.relname`,
      )
    )
      .map((row) => row.name)
      .filter(plainTableName),
  );
}

const leagueColumn = (table) => (table === 'leagues' ? 'id' : 'league_id');

/** One value read by the tables' owner (it passes the fence), in a transaction rolled back. */
async function ownerSees(owner, text, params) {
  return rolledBack(owner, async (t) => Object.values(await t.one(text, params))[0], {
    asApp: false,
  });
}
const setting = (value) => value ?? '';

/** The cases, in the order they run. `tables` is what leagueTables read. */
export function caseList(tables) {
  const single = [
    {
      name: 'app-login-runs-as-app-user-without-power',
      hostedSafe: true,
      expected: {
        role: 'app_user',
        super: false,
        bypass: false,
        loginSuper: false,
        loginBypass: false,
      },
      run: ({ app }) =>
        rolledBack(app, async (t) => {
          const row = await t.one(
            `select current_user as role,
               r.rolsuper as super, r.rolbypassrls as bypass,
               s.rolsuper as login_super, s.rolbypassrls as login_bypass
             from pg_catalog.pg_roles r, pg_catalog.pg_roles s
             where r.rolname = current_user and s.rolname = session_user`,
          );
          return {
            role: row.role,
            super: row.super,
            bypass: row.bypass,
            loginSuper: row.login_super,
            loginBypass: row.login_bypass,
          };
        }),
    },
    {
      name: 'no-account-set-reads-no-account-profile-or-profile-access',
      hostedSafe: true,
      expected: { accounts: 0, profiles: 0, profileAccess: 0 },
      run: ({ app, word }) =>
        rolledBack(app, async (t) => {
          const world = await madeUpWorld(t, word);
          await t.set('', world.a.account);
          await t.rows('select public.create_own_profile($1, $2, $3)', [
            'Made-up',
            'Checker',
            '2010-03-04',
          ]);
          await t.set();
          const row = await t.one(
            `select (select count(*)::int from public.accounts) as accounts,
               (select count(*)::int from public.profiles) as profiles,
               (select count(*)::int from public.profile_access) as profile_access`,
          );
          return {
            accounts: row.accounts,
            profiles: row.profiles,
            profileAccess: row.profile_access,
          };
        }),
    },
    {
      name: 'own-profile-read-by-its-own-account-only',
      hostedSafe: true,
      expected: { accountA: 1, accountB: 0, noAccount: 0 },
      run: ({ app, word }) =>
        rolledBack(app, async (t) => {
          const world = await madeUpWorld(t, word);
          await t.set('', world.a.account);
          await t.rows('select public.create_own_profile($1, $2, $3)', [
            'Made-up',
            'Checker',
            '2010-03-04',
          ]);
          const count = async (account) => {
            await t.set('', account);
            return (await t.one('select count(*)::int as n from public.profiles')).n;
          };
          return {
            accountA: await count(world.a.account),
            accountB: await count(world.b.account),
            noAccount: await count(''),
          };
        }),
    },
    {
      name: 'no-league-set-reads-no-row-of-any-league-table',
      needsWorld: true,
      expected: [],
      // The committed world has a row of both leagues in every league table.
      run: ({ app }) =>
        rolledBack(app, async (t) => {
          await t.set();
          const seen = [];
          for (const table of tables) {
            const { n } = await t.one(`select count(*)::int as n from public.${table}`);
            if (n > 0) seen.push(`${table}: ${n}`);
          }
          return seen;
        }),
    },
    ...tables.map((table) => ({
      name: `fence-holds-on-${table}`,
      needsWorld: true,
      usesOwner: true,
      expected: {
        otherLeaguesRowThere: true,
        rowSecurity: true,
        forced: true,
        otherLeaguesRows: 0,
      },
      run: async ({ app, owner, world }) => {
        // First the owner: a row of league B is there, or the case proves nothing.
        const there = await ownerSees(
          owner,
          `select exists (select 1 from public.${table} where ${leagueColumn(table)} = $1) as there`,
          [world.b.leagueId],
        );
        if (there !== true) return { otherLeaguesRowThere: false };
        return rolledBack(app, async (t) => {
          await t.set(world.a.leagueId, world.a.ownerId);
          const fence = await t.one(
            `select c.relrowsecurity as on, c.relforcerowsecurity as forced
             from pg_catalog.pg_class c where c.oid = $1::regclass`,
            [`public.${table}`],
          );
          const { n } = await t.one(
            `select count(*)::int as n from public.${table} where ${leagueColumn(table)} <> $1`,
            [world.a.leagueId],
          );
          return {
            otherLeaguesRowThere: true,
            rowSecurity: fence.on,
            forced: fence.forced,
            otherLeaguesRows: n,
          };
        });
      },
    })),
    {
      name: 'own-teams-read-as-the-app-does-only-in-its-own-league',
      needsWorld: true,
      expected: { ownLeague: true, withOtherLeagueSet: [], otherLeaguesMember: [], noAccount: [] },
      // listTeamsOfAccount itself, through withTransaction, as the app's start page reads it.
      run: async ({ app, world }) => {
        const db = createDatabase({
          kind: 'postgres',
          url: app.url,
          maxConnections: 1,
          ...(app.ca === undefined ? {} : { ca: app.ca }),
          ...(app.ssl === undefined ? {} : { ssl: app.ssl }),
        });
        try {
          const teams = (leagueId, accountId, seasonId) =>
            withTransaction(db, { leagueId, accountId }, (scope) =>
              listTeamsOfAccount(scope, seasonId),
            );
          const { a, b } = world;
          const own = await teams(a.leagueId, a.memberId, a.seasonId);
          return {
            ownLeague: own.includes(a.teamId),
            withOtherLeagueSet: await teams(b.leagueId, a.memberId, b.seasonId),
            otherLeaguesMember: await teams(a.leagueId, b.memberId, a.seasonId),
            noAccount: await teams(a.leagueId, undefined, a.seasonId),
          };
        } finally {
          await db.close();
        }
      },
    },
    {
      name: 'insert-naming-another-league-refused',
      hostedSafe: true,
      expected: { sites: '42501', siteReleases: '42501', teams: '42501', people: '42501' },
      run: ({ app, word }) =>
        rolledBack(app, async (t) => {
          const { a, b } = await madeUpWorld(t, word);
          await t.set(a.league, a.account);
          return {
            sites: await t.attempt(
              `insert into public.sites (league_id, starting_design, design_draft) values ($1, 'neutral', '{"version": 1}')`,
              [b.league],
            ),
            siteReleases: await t.attempt(
              `insert into public.site_releases (league_id, number, starting_design, design, published_by_account_id)
               values ($1, 2, 'neutral', '{"version": 1}', $2)`,
              [b.league, a.account],
            ),
            teams: await t.attempt(
              `insert into public.teams (league_id, season_id, slug, name, stats_visibility)
               values ($1, $2, 'another-team', 'Another team', 'everyone')`,
              [b.league, b.season],
            ),
            people: await t.attempt(`insert into public.people (league_id) values ($1)`, [
              b.league,
            ]),
          };
        }),
    },
    {
      name: 'site-cannot-point-at-another-leagues-release',
      hostedSafe: true,
      expected: { otherLeague: '23503', ownLeague: 'allowed' },
      run: ({ app, word }) =>
        rolledBack(app, async (t) => {
          const { a, b } = await madeUpWorld(t, word);
          await t.set(a.league, a.account);
          const point = (release) =>
            t.attempt('update public.sites set published_release_id = $1 where id = $2', [
              release,
              a.site,
            ]);
          return { otherLeague: await point(b.release), ownLeague: await point(a.release) };
        }),
    },
    {
      name: 'release-is-history-for-the-app',
      hostedSafe: true,
      expected: {
        change: '42501',
        remove: '42501',
        changeWithPurge: '42501',
        removeWithPurge: '42501',
      },
      run: ({ app, word }) =>
        rolledBack(app, async (t) => {
          const { a } = await madeUpWorld(t, word);
          await t.set(a.league, a.account);
          const change = () =>
            t.attempt('update public.site_releases set number = 9 where id = $1', [a.release]);
          const remove = () =>
            t.attempt('delete from public.site_releases where id = $1', [a.release]);
          const before = { change: await change(), remove: await remove() };
          await t.rows(`select set_config('srleagues.history_purge', $1, true)`, [a.league]);
          return { ...before, changeWithPurge: await change(), removeWithPurge: await remove() };
        }),
    },
    {
      name: 'staff-names-function-names-only-its-own-league',
      hostedSafe: true,
      expected: {
        names: 1,
        ownOwner: true,
        otherOwner: false,
        definer: true,
        ownedByTablesOwner: true,
      },
      run: ({ app, word }) =>
        rolledBack(app, async (t) => {
          const { a, b } = await madeUpWorld(t, word);
          await t.set(a.league, a.account);
          const ids = (
            await t.rows('select account_id::text as id from public.access_list_names()')
          ).map((row) => row.id);
          const fn = await t.one(
            `select p.prosecdef as definer,
               p.proowner = (select relowner from pg_catalog.pg_class where oid = 'public.leagues'::regclass) as owned
             from pg_catalog.pg_proc p where p.oid = 'public.access_list_names()'::regprocedure`,
          );
          return {
            names: ids.length,
            ownOwner: ids.includes(a.account),
            otherOwner: ids.includes(b.account),
            definer: fn.definer,
            ownedByTablesOwner: fn.owned,
          };
        }),
    },
    {
      name: 'date-style-is-iso-and-a-birth-date-reads-back-as-written',
      hostedSafe: true,
      expected: { dateStyle: 'ISO', birthDate: '2010-03-04' },
      run: ({ app, word }) =>
        rolledBack(app, async (t) => {
          const { a } = await madeUpWorld(t, word);
          await t.set(a.league, a.account);
          const style = await t.one('select current_setting($1) as value', ['DateStyle']);
          const born = await t.one(
            'select birth_date::text as value from public.people where id = $1',
            [a.person],
          );
          return { dateStyle: String(style.value).split(',')[0].trim(), birthDate: born.value };
        }),
    },
    {
      name: 'every-leagues-time-zone-is-known-to-the-server',
      usesOwner: true,
      expected: { missing: [] },
      // As the tables' owner, reading only: the zone of every league there is.
      run: ({ owner }) =>
        rolledBack(
          owner,
          async (t) => {
            const rows = await t.rows(
              `select distinct z.name from (
                 select time_zone as name from public.leagues
                 union select unnest($1::text[])) z
               where not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = z.name)
               order by 1`,
              [['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC']],
            );
            return { missing: rows.map((row) => row.name) };
          },
          { asApp: false },
        ),
    },
    {
      name: 'database-clock-agrees-with-this-computer',
      hostedSafe: true,
      expected: { withinTwoSeconds: true },
      run: ({ app }) =>
        rolledBack(app, async (t) => {
          const before = Date.now();
          const { ms } = await t.one(
            'select (extract(epoch from clock_timestamp()) * 1000)::float8 as ms',
          );
          const after = Date.now();
          const within = ms >= before - 2000 && ms <= after + 2000;
          return within
            ? { withinTwoSeconds: true }
            : { withinTwoSeconds: false, offsetSeconds: Math.round((ms - after) / 1000) };
        }),
    },
    {
      name: 'release-is-history-for-the-tables-owner',
      usesOwner: true,
      expected: { change: '23001', remove: '23001', removeWithPurge: 'allowed' },
      run: ({ owner, word }) =>
        rolledBack(
          owner,
          async (t) => {
            const { id: account } = await t.one(
              'insert into public.accounts (email) values ($1) returning id::text as id',
              [`check-${word}-owner@example.com`],
            );
            const { id: league } = await t.one(
              `insert into public.leagues (slug, name, time_zone, audience, listed, owner_account_id)
               values ($1, 'Made-up check owner', 'UTC', 'adult', false, $2) returning id::text as id`,
              [`check-${word}-owner`, account],
            );
            const { id: release } = await t.one(
              `insert into public.site_releases (league_id, number, starting_design, design, published_by_account_id)
               values ($1, 1, 'neutral', '{"version": 1}', $2) returning id::text as id`,
              [league, account],
            );
            const change = await t.attempt(
              'update public.site_releases set number = 9 where id = $1',
              [release],
            );
            const remove = await t.attempt('delete from public.site_releases where id = $1', [
              release,
            ]);
            await t.rows(`select set_config('srleagues.history_purge', $1, true)`, [league]);
            return {
              change,
              remove,
              removeWithPurge: await t.attempt('delete from public.site_releases where id = $1', [
                release,
              ]),
            };
          },
          { asApp: false },
        ),
    },
  ];
  return [...single, ...races, ...committedCases];
}

/** How long the sides of a race wait for each other before the case fails. */
const meetingLimitMs = 10_000;

/**
 * Resolves for each caller once `count` callers are waiting: all are inside at once. A
 * caller still waiting after `ms` is refused (MEETING_TIMEOUT): the case fails, never hangs.
 */
function meetingPoint(count, ms = meetingLimitMs) {
  let waiting = 0;
  let open = () => {};
  const opened = new Promise((resolve) => (open = resolve));
  return async () => {
    waiting += 1;
    if (waiting === count) open();
    let timer;
    const late = new Promise((_, refuse) => {
      timer = setTimeout(
        () => refuse(Object.assign(new Error('late'), { code: 'MEETING_TIMEOUT' })),
        ms,
      );
    });
    try {
      await Promise.race([opened, late]);
    } finally {
      clearTimeout(timer);
    }
  };
}

const poolSize = 5;
const poolRequests = 50;

/** What one request of the pool reads: its setting, the leagues and the people it sees. */
const poolRead = `select current_setting('app.league_id', true) as setting,
   array(select l.id::text from public.leagues l order by 1) as leagues,
   array(select distinct p.league_id::text from public.people p order by 1) as people_of,
   array(select distinct p.visibility from public.people p order by 1) as names`;

const races = [
  {
    name: 'two-connections-at-once-each-keep-their-own-league',
    needsWorld: true,
    // Both leagues are committed, so a fence that let either through would show it.
    expected: [true, true],
    run: ({ app, world }) => {
      const meet = meetingPoint(2);
      return Promise.all(
        [world.a, world.b].map((league) =>
          rolledBack(app, async (t) => {
            await t.set(league.leagueId, league.ownerId);
            await meet();
            const row = await t.one(poolRead);
            return (
              row.setting === league.leagueId &&
              row.leagues.length === 1 &&
              row.leagues[0] === league.leagueId &&
              row.people_of.length === 1 &&
              row.people_of[0] === league.leagueId
            );
          }),
        ),
      );
    },
  },
  {
    name: `${poolRequests}-requests-through-a-pool-each-see-their-own-league-and-names`,
    needsWorld: true,
    // Requests take turns: league A (names in full), league B (set to initials), and a
    // request with no league at all (as a sign-in page's), which sets nothing.
    expected: { right: poolRequests },
    run: async ({ app, plant, shared, world }) => {
      const pool = [];
      shared.pool = pool;
      for (let i = 0; i < poolSize; i += 1) pool.push(await connect(app));
      const turns = [
        { league: world.a.leagueId, names: ['none'] },
        { league: world.b.leagueId, names: ['initials'] },
        { league: undefined, names: [] },
      ];
      const free = [...pool];
      const waiters = [];
      const take = () =>
        free.length > 0
          ? Promise.resolve(free.pop())
          : new Promise((resolve) => waiters.push(resolve));
      const give = (session) =>
        waiters.length > 0 ? waiters.shift()(session) : free.push(session);
      const request = async (i) => {
        const turn = turns[i % turns.length];
        const session = await take();
        try {
          const t = inside(session);
          await session.exec('begin');
          await session.exec('set local role app_user');
          // As withTransaction does: for this transaction only. The plant sets it for the
          // whole connection, which then leaks into whatever transaction comes next.
          if (turn.league !== undefined) await t.set(turn.league, '', !plant.leakingPool);
          const row = await t.one(poolRead);
          // A transaction that wrote nothing ends as the app's does, committed, so a
          // setting made for the whole connection would outlive it.
          await session.exec('commit');
          const own = turn.league === undefined ? [] : [turn.league];
          return (
            setting(row.setting) === (turn.league ?? '') &&
            JSON.stringify(row.leagues) === JSON.stringify(own) &&
            JSON.stringify(row.people_of) === JSON.stringify(own) &&
            JSON.stringify(row.names) === JSON.stringify(turn.names)
          );
        } finally {
          give(session);
        }
      };
      const seen = await Promise.all(Array.from({ length: poolRequests }, (_, i) => request(i)));
      return { right: seen.filter(Boolean).length };
    },
  },
  {
    name: 'no-league-carried-to-the-next-transaction-or-a-bare-query',
    needsWorld: true,
    expected: Array.from({ length: poolSize }, () => ({ nextTransaction: '', bareQuery: '' })),
    run: async ({ shared }) => {
      const pool = shared.pool ?? [];
      if (pool.length === 0) throw Object.assign(new Error('no pool'), { code: 'NO_POOL' });
      try {
        const seen = [];
        for (const session of pool) {
          const t = inside(session);
          await session.exec('begin');
          await session.exec('set local role app_user');
          const next = await t.one(`select current_setting('app.league_id', true) as setting`);
          await session.exec('rollback');
          const bare = await t.one(`select current_setting('app.league_id', true) as setting`);
          seen.push({ nextTransaction: setting(next.setting), bareQuery: setting(bare.setting) });
        }
        return seen;
      } finally {
        await Promise.all(pool.map((session) => session.close()));
        shared.pool = [];
      }
    },
  },
  {
    name: 'held-snapshot-is-repeatable-read-and-read-only',
    hostedSafe: true,
    expected: {
      isolation: 'repeatable read',
      readOnly: 'on',
      sameSnapshot: true,
      othersMovedOn: true,
      write: '25006',
    },
    run: ({ app, word }) =>
      rolledBack(
        app,
        async (t) => {
          await t.set();
          const first = (await t.one('select pg_current_snapshot()::text as s')).s;
          // Another connection commits a transaction of its own meanwhile (an id taken,
          // nothing written), as a save in another session would.
          const other = await connect(app);
          let fresh;
          try {
            await other.exec('begin');
            await other.query('select pg_current_xact_id()');
            await other.exec('commit');
            fresh = (await other.query('select pg_current_snapshot()::text as s')).rows[0]?.s;
          } finally {
            await other.close();
          }
          const again = (await t.one('select pg_current_snapshot()::text as s')).s;
          const facts = await t.one(
            `select current_setting('transaction_isolation') as isolation,
               current_setting('transaction_read_only') as read_only`,
          );
          return {
            isolation: facts.isolation,
            readOnly: facts.read_only,
            sameSnapshot: first === again,
            othersMovedOn: fresh !== first,
            write: await t.attempt(
              `insert into public.leagues (slug, name, time_zone, audience, listed, owner_account_id)
               values ($1, 'Made-up', 'UTC', 'adult', false, gen_random_uuid())`,
              [`check-${word}-held`],
            ),
          };
        },
        { begin: 'begin isolation level repeatable read, read only' },
      ),
  },
];

/**
 * The last case on this computer: what the run committed is gone again, and so is anything
 * else with the fixed prefix, whichever run left it (T-644): what is left is named.
 */
const removedAtTheEnd = {
  name: 'everything-this-run-committed-is-removed-at-the-end',
  usesOwner: true,
  expected: { left: [] },
  run: async ({ owner, ledger }) => {
    const session = await connect(owner);
    try {
      await learn(session, leftoverPrefix, ledger);
      return { left: await removeCommitted(session, ledger) };
    } finally {
      await session.close();
    }
  },
};

/** May a case run on `target`? On a hosted database only one marked hostedSafe (T-643). */
const runsOn = (one, target) => target.kind === 'local' || one.hostedSafe === true;

/**
 * On Ctrl-C (SIGINT) or SIGTERM during a run on this computer (T-644): no case goes on,
 * each open connection is closed, what carries the run's marker (`word` after the fixed
 * prefix) is removed, `say` tells what, and the process ends with 130 or 143.
 */
export function removeOnStop({ target, word, say = console.log }) {
  if (target.kind !== 'local' || target.owner === undefined) return;
  let stopping = false;
  const stop = async (signal) => {
    if (stopping) return;
    stopping = true;
    say(words.stopping(signal));
    try {
      await stopConnecting();
      const { left } = await removeMarked(target.owner, runMarker(word));
      say(left.length === 0 ? words.removedAfterStop : words.leftAfterStop(left));
    } catch (error) {
      say(words.cannotRemoveAfterStop(codeOf(error)));
    }
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };
  process.on('SIGINT', () => void stop('SIGINT'));
  process.on('SIGTERM', () => void stop('SIGTERM'));
}

/**
 * Runs every case on `target`; one result per case, in order, each also handed to
 * `onResult` as it ends. Throws when it cannot connect. Known gaps are judged against
 * scripts/check-real-database-gaps.mjs (T-642). Every row committed carries the fixed
 * prefix and `word` (T-644); on this computer, what an earlier run left with the prefix is
 * removed first, and `onNote` gets one line saying so.
 */
export async function runCases({
  target,
  plant = {},
  word: given = randomBytes(4).toString('hex'),
  onResult = () => {},
  onNote = () => {},
}) {
  const word = runMarker(given);
  const tables = await leagueTables(target.app);
  if (target.kind === 'local' && target.owner !== undefined) {
    const earlier = await removeMarked(target.owner, leftoverPrefix);
    const { leagues, accounts, profiles } = earlier.found;
    if (leagues + accounts + profiles > 0) onNote(words.earlierLeftovers(earlier));
  }
  const ledger = newLedger();
  const shared = {};
  const results = [];
  const record = (result) => {
    results.push(result);
    onResult(result);
  };
  let world;
  const worldFor = async () => {
    if (world === undefined) {
      const session = await connect(target.owner);
      try {
        world = { made: await makeEveryTableWorld(session, word, ledger) };
      } catch (error) {
        world = { error };
      } finally {
        await session.close();
      }
    }
    if ('error' in world) throw world.error;
    return world.made;
  };
  const list = [...caseList(tables), ...(target.kind === 'local' ? [removedAtTheEnd] : [])];
  let index = 0;
  for (const one of list) {
    if (runStopped()) break;
    index += 1;
    const gap = gapOf(one.name);
    if (!runsOn(one, target)) {
      record(notRun(one.name, gap));
      continue;
    }
    try {
      const env = {
        app: target.app,
        // The owner only to a case that says it uses it.
        owner: one.usesOwner === true ? target.owner : undefined,
        world: one.needsWorld === true ? await worldFor() : undefined,
        ledger,
        plant,
        shared,
        word: `${word}-${index}`,
      };
      const seen = await one.run(env);
      if (runStopped()) break;
      record(withKnownGap(judge(one.name, one.expected, seen), gap));
    } catch (error) {
      if (runStopped()) break;
      record(withKnownGap(thrown(one.name, error), gap));
    }
  }
  return results;
}

/** Every case's name and marks, for the test that no case using the owner or committing is hostedSafe. */
export const caseMarks = (tables) =>
  [...caseList(tables), removedAtTheEnd].map((one) => ({
    name: one.name,
    hostedSafe: one.hostedSafe === true,
    usesOwner: one.usesOwner === true,
    commits: one.commits === true || one.needsWorld === true,
  }));

/** The fixed prefix every committed made-up row carries, for the test of a stopped run (T-644). */
export { leftoverPrefix };
