// The committed made-up world of `npm run check:real-database` (step 2.208, fix round 1),
// for this computer's throw-away PostgreSQL only: two made-up leagues, each with a row in
// EVERY league table, made by the tables' owner with the two-league isolation harness's
// own seed (seedEveryTableLeague, which two-leagues.test.ts holds to a row in every league table),
// committed so the app's login on another connection can be fenced away from them, and the
// owner can see they are there. A fence case on a table where the other league has no row
// proves nothing, so each fence case first asks the owner, and fails by name if not.
//
// Everything this run committed (these two leagues, the committed cases' leagues, their
// accounts and profiles) is removed at the end by `removeCommitted`, as the owner, the
// history guard opened for one league at a time (srleagues.history_purge), and what could
// not be removed is named in a case of its own: nothing is left without a line saying so.
import { randomUUID } from 'node:crypto';
import { connectPostgresDriver } from '@srleagues/database';
// By path: the seed is not in the package's index.ts, so no app can import it (T-644).
import {
  seedAccountWithProfile,
  seedEveryTableLeague,
  seedProfile,
} from '../packages/database/src/every-table-seed/index.ts';
import { plainTableName } from './check-real-database-rules.mjs';

/** How long one statement, or a transaction left idle, may take before the server ends it. */
export const statementLimit = '20s';
export const idleLimit = '60s';

/** A connection of `login`, with the server's own limits set, so no case can hang. */
export async function connectChecked(login) {
  const session = await connectPostgresDriver(login.url, {
    ...(login.ca === undefined ? {} : { ca: login.ca }),
    ...(login.ssl === undefined ? {} : { ssl: login.ssl }),
  });
  try {
    await session.exec(
      `set statement_timeout = '${statementLimit}'; set idle_in_transaction_session_timeout = '${idleLimit}'`,
    );
  } catch (error) {
    await session.close();
    throw error;
  }
  return session;
}

/** What this run committed, removed at the end. */
export const newLedger = () => ({ leagues: new Set(), accounts: new Set(), profiles: new Set() });

/** The owner's session as the harness's seed expects it (query, and transaction as a savepoint). */
function seedSql(session) {
  let mark = 0;
  const sql = {
    query: (text, params = []) => session.query(text, params),
    exec: (text) => session.exec(text),
    async transaction(fn) {
      mark += 1;
      const name = `seed_${mark}`;
      await session.exec(`savepoint ${name}`);
      const result = await fn(sql);
      await session.exec(`release savepoint ${name}`);
      return result;
    },
  };
  return sql;
}

/**
 * Seeds leagues A and B as the owner, committed. `ledger` learns every league, account and
 * profile first, so a seed that fails half-way is still removed at the end.
 */
export async function makeEveryTableWorld(session, word, ledger) {
  const marker = `chk${word}`;
  const sql = seedSql(session);
  await session.exec('begin');
  try {
    const shared = await seedAccountWithProfile(
      sql,
      `${marker}-both@example.test`,
      'Shared',
      'Person',
    );
    const child = await seedProfile(sql, shared.accountId, 'Shared', 'Child', 'guardian');
    const a = await seedEveryTableLeague(sql, `${marker}a`, shared.accountId, child);
    const b = await seedEveryTableLeague(sql, `${marker}b`, shared.accountId, child);
    // One league set to hidden names (initials), the other in full: the pool case reads it.
    await session.query(`update public.people set visibility = 'initials' where league_id = $1`, [
      b.leagueId,
    ]);
    await session.query(`update public.people set visibility = 'none' where league_id = $1`, [
      a.leagueId,
    ]);
    // Each league's member "is" its rostered person (their own profile, 'self'), as the
    // app's "my team" read looks for (listTeamsOfAccount).
    for (const league of [a, b])
      await session.query('update public.people set profile_id = $2 where id = $1', [
        league.personId,
        league.memberProfileId,
      ]);
    await session.exec('commit');
    return { a, b, shared: shared.accountId, marker };
  } catch (error) {
    await session.exec('rollback');
    throw error;
  } finally {
    // Whatever was committed under this run's marker goes in the ledger.
    await learn(session, marker, ledger);
  }
}

/** The leagues, accounts and profiles whose texts carry `marker`, into `ledger`. */
async function learn(session, marker, ledger) {
  const like = `%${marker}%`;
  const { rows } = await session.query(
    `select 'league' as kind, id::text as id from public.leagues where slug like $1 or name like $1
     union all select 'account', id::text from public.accounts where email like $1
     union all select 'profile', pa.profile_id::text from public.profile_access pa
       join public.accounts a on a.id = pa.account_id where a.email like $1`,
    [like],
  );
  for (const row of rows) {
    if (row.kind === 'league') ledger.leagues.add(row.id);
    else if (row.kind === 'account') ledger.accounts.add(row.id);
    else ledger.profiles.add(row.id);
  }
}

/** Every public table (as the owner sees them) with a column named `column`. */
async function tablesWith(session, column) {
  const { rows } = await session.query(
    `select c.relname as name from pg_catalog.pg_class c
     join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attname = $1 and not a.attisdropped
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`,
    [column],
  );
  return rows.map((row) => row.name).filter(plainTableName);
}

/** Every (table, column) in public holding a key of `target` (accounts or profiles). */
async function keysOf(session, target) {
  const { rows } = await session.query(
    `select c.relname as name, a.attname as col
     from pg_catalog.pg_constraint k
     join pg_catalog.pg_class c on c.oid = k.conrelid
     join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = any(k.conkey)
     where k.contype = 'f' and k.confrelid = $1::regclass
       and c.relnamespace = 'public'::regnamespace order by 1, 2`,
    [`public.${target}`],
  );
  return rows.filter((row) => plainTableName(row.name) && plainTableName(row.col));
}

/** Deletes; the number of rows gone, or 0 when refused (the transaction goes on). */
async function tryDelete(session, text, params) {
  const mark = `remove_${randomUUID().replaceAll('-', '')}`;
  await session.exec(`savepoint ${mark}`);
  try {
    const { rows } = await session.query(
      `with gone as (${text} returning 1) select count(*)::int as n from gone`,
      params,
    );
    await session.exec(`release savepoint ${mark}`);
    return rows[0]?.n ?? 0;
  } catch {
    // Refused for now (a row still pointing at it, a guard): tried again on the next pass,
    // and anything still there at the end is named by leftOver.
    await session.exec(`rollback to savepoint ${mark}`);
    return 0;
  }
}

/** What of `ledger` is still there: `table: n` for each table holding some. */
async function leftOver(session, ledger) {
  const leagues = [...ledger.leagues];
  const left = [];
  for (const table of await tablesWith(session, 'league_id')) {
    const { rows } = await session.query(
      `select count(*)::int as n from public.${table} where league_id = any($1::uuid[])`,
      [leagues],
    );
    if ((rows[0]?.n ?? 0) > 0) left.push(`${table}: ${rows[0].n}`);
  }
  for (const [table, ids] of [
    ['leagues', leagues],
    ['accounts', [...ledger.accounts]],
    ['profiles', [...ledger.profiles]],
  ]) {
    const { rows } = await session.query(
      `select count(*)::int as n from public.${table} where id = any($1::uuid[])`,
      [ids],
    );
    if ((rows[0]?.n ?? 0) > 0) left.push(`${table}: ${rows[0].n}`);
  }
  return left;
}

/**
 * Removes everything in `ledger`, as the owner, committed: each league's rows (its history
 * guard opened for that league only), then the rows naming its accounts and profiles, then
 * those. Passes until nothing more goes. Returns what is left (`[]` when all is gone).
 */
export async function removeCommitted(session, ledger) {
  if (ledger.leagues.size + ledger.accounts.size + ledger.profiles.size === 0) return [];
  const leagueTables = await tablesWith(session, 'league_id');
  const accountKeys = await keysOf(session, 'accounts');
  const profileKeys = await keysOf(session, 'profiles');
  const accounts = [...ledger.accounts];
  const profiles = [...ledger.profiles];
  await session.exec('begin');
  try {
    for (let pass = 0; pass < 12; pass += 1) {
      let gone = 0;
      for (const league of ledger.leagues) {
        await session.query(`select set_config('srleagues.history_purge', $1, true)`, [league]);
        for (const table of leagueTables)
          gone += await tryDelete(session, `delete from public.${table} where league_id = $1`, [
            league,
          ]);
        gone += await tryDelete(session, 'delete from public.leagues where id = $1', [league]);
      }
      await session.query(`select set_config('srleagues.history_purge', '', true)`);
      for (const [keys, ids] of [
        [profileKeys, profiles],
        [accountKeys, accounts],
      ])
        for (const { name, col } of keys)
          gone += await tryDelete(
            session,
            `delete from public.${name} where ${col} = any($1::uuid[])`,
            [ids],
          );
      gone += await tryDelete(session, 'delete from public.profiles where id = any($1::uuid[])', [
        profiles,
      ]);
      gone += await tryDelete(session, 'delete from public.accounts where id = any($1::uuid[])', [
        accounts,
      ]);
      if (gone === 0) break;
    }
    const left = await leftOver(session, ledger);
    await session.exec('commit');
    return left;
  } catch (error) {
    await session.exec('rollback');
    throw error;
  }
}
