// Migration 0045 (step 2.231, T-800): the eight history tables refuse TRUNCATE, whoever
// sends it, the tables' owner included; their rows stay. The purge's own run, on a real
// PostgreSQL, is tests/real-postgres/history-never-emptied.test.ts.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshSchema, newLeague, one, refused } from './schema.test-helper.ts';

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

let db: PGlite;
beforeAll(async () => {
  db = await freshSchema();
});
afterAll(async () => {
  await db.close();
});

describe('history tables (0045)', () => {
  it('each carries the one statement trigger that refuses truncate, enabled', async () => {
    const found = await db.query<{ table: string }>(
      `select t.tgrelid::regclass::text as table from pg_trigger t
       where t.tgfoid = 'public.refuse_history_truncate()'::regprocedure and t.tgenabled = 'O'
       order by 1`,
    );
    const named = (name: string) => (name.includes('.') ? name : `public.${name}`);
    expect(found.rows.map((row) => named(row.table)).sort()).toEqual([...historyTables].sort());
  });

  it('refuses truncate by the owner on each, and the rows stay', async () => {
    const league = await newLeague(db);
    await db.query(
      `insert into activity_log (league_id, action, summary)
       values ($1, 'leagues.create', 'Made-up entry')`,
      [league.leagueId],
    );
    const before = await one<{ n: number }>(db, 'select count(*)::int as n from activity_log');
    expect(before.n).toBeGreaterThan(0);
    for (const table of historyTables) {
      await expect(
        db.transaction((tx) => tx.query(`truncate ${table} cascade`)),
        table,
      ).rejects.toMatchObject(refused.privilege);
    }
    expect(await one(db, 'select count(*)::int as n from activity_log')).toEqual(before);
  });
});
