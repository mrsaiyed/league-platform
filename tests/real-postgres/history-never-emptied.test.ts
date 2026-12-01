// History that cannot be emptied (0045, step 2.231, T-800) on a real PostgreSQL: as the
// tables' owner, TRUNCATE of each of the eight history tables is refused and its rows
// stay; the league purge (purge_league_history, unchanged) still removes a purged
// league's history row by row and leaves every other league's.
import type { PostgresDriver } from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fresh, makeMadeUpLeague, ownerSession } from './server.ts';

const historyTables = [
  'public.activity_log',
  'public.command_receipts',
  'public.support_access_log',
  'public.schedule_revisions',
  'public.game_corrections',
  'public.game_events',
  'platform.activity_log',
  'public.site_releases',
];

let owner: PostgresDriver;
let purged: string;
let kept: string;

const count = async (sql: string, values: unknown[] = []) =>
  Number((await owner.query<{ n: number }>(sql, values)).rows[0]?.n);

beforeAll(async () => {
  purged = await makeMadeUpLeague(`purged-${fresh()}`);
  kept = await makeMadeUpLeague(`kept-${fresh()}`);
  owner = await ownerSession();
}, 180_000);
afterAll(async () => {
  await owner.close();
});

describe('the history tables, emptied by their owner', () => {
  it('refuses truncate on each of the eight, and the rows stay', async () => {
    const owns = await owner.query<{ owns: boolean }>(
      `select bool_and(pg_has_role(current_user, c.relowner, 'MEMBER')) as owns
       from pg_class c where c.oid = any($1::text[]::regclass[])`,
      [historyTables],
    );
    expect(owns.rows[0]?.owns).toBe(true);
    expect(await count('select count(*)::int as n from public.activity_log')).toBeGreaterThan(0);
    for (const table of historyTables) {
      const before = await count(`select count(*)::int as n from ${table}`);
      let answer = 'allowed';
      await owner.exec('begin');
      try {
        await owner.exec(`truncate ${table} cascade`);
      } catch (error) {
        answer = String((error as { code?: unknown }).code);
      } finally {
        await owner.exec('rollback');
      }
      expect({ table, answer }).toEqual({ table, answer: '42501' });
      expect(await count(`select count(*)::int as n from ${table}`)).toBe(before);
    }
  });

  it('still lets the purge remove a purged league’s history, and only that league’s', async () => {
    const logOf = (league: string) =>
      count('select count(*)::int as n from public.activity_log where league_id = $1', [league]);
    expect(await logOf(purged)).toBeGreaterThan(0);
    const keptBefore = await logOf(kept);
    expect(keptBefore).toBeGreaterThan(0);
    await owner.query(
      `update public.leagues set deleted_at = now() - interval '31 days',
         deleted_by_account_id = owner_account_id where id = $1`,
      [purged],
    );
    await owner.query('select public.purge_league_history($1)', [purged]);
    expect(await logOf(purged)).toBe(0);
    expect(await logOf(kept)).toBe(keptBefore);
  });
});
