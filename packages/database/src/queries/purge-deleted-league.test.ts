// The nightly purge of a deleted league (0039, O-10, step 2.133 fix round 2) over every
// league the seed makes: each, deleted over 30 days ago, is erased whole by the real
// function, and every other league keeps every row. The seed's lakeside has coaches'
// grants on its teams, and each league is given one more coach's grant by hand, so a
// purge that removes teams before the grants that point at them fails here.
import type { PGlite } from '@electric-sql/pglite';
import { purgeDeletedLeague as purgeCommand, type BinTx } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { freshSchema, newAccount, one } from '../schema/schema.test-helper.ts';
import { seedAllLeaguesInto } from '../seed/seed-all-leagues.ts';
import { accessStore } from '../stores/access-store.ts';
import { activityLogStore } from '../stores/activity-log-store.ts';
import { binStore } from '../stores/bin-store.ts';
import { jobsStore } from '../stores/jobs-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let binRun: ReturnType<typeof commandTransaction<BinTx>>;
let leagues: { id: string; slug: string }[];
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  binRun = commandTransaction<BinTx>(db, (scope) => ({
    jobs: jobsStore(scope),
    bin: binStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
  await seedAllLeaguesInto(pglite);
  leagues = (
    await pglite.query<{ id: string; slug: string }>('select id, slug from leagues order by slug')
  ).rows;
  for (const league of leagues) {
    const coach = await newAccount(pglite);
    await pglite.query(
      `insert into role_grants (league_id, account_id, role, scope_type, scope_id)
       select $1, $2, 'coach', 'team', t.id from teams t
       where t.league_id = $1 and t.deleted_at is null order by t.created_at, t.id limit 1`,
      [league.id, coach],
    );
  }
}, 300_000);
afterAll(async () => {
  await db.close();
  await pglite.close();
});

async function rowsOf(leagueId: string): Promise<Record<string, number>> {
  const { rows } = await pglite.query<{ table_name: string; row_count: number }>(
    'select table_name, row_count::int as row_count from public.league_rows($1)',
    [leagueId],
  );
  return Object.fromEntries(rows.map((r) => [r.table_name, r.row_count]));
}

describe('purging every seed league', () => {
  it('erases each whole, its coaches’ grants included, and leaves the others every row', async () => {
    // Every seed league, and the coach's grant made above in each.
    expect(leagues.length).toBeGreaterThanOrEqual(3);
    for (const league of leagues) {
      const grants = await one<{ n: number }>(
        pglite,
        `select count(*)::int as n from role_grants
         where league_id = $1 and role = 'coach' and scope_team_id is not null`,
        [league.id],
      );
      expect(grants.n, league.slug).toBeGreaterThan(0);
    }
    const before = new Map<string, Record<string, number>>();
    for (const league of leagues) before.set(league.id, await rowsOf(league.id));
    const lakeside = leagues.find((league) => league.slug === 'lakeside');
    expect(lakeside).toBeDefined();
    expect(before.get(lakeside!.id)!['public.role_grants']).toBeGreaterThan(1);

    const purged: string[] = [];
    for (const league of leagues) {
      await pglite.query(
        `update leagues set deleted_at = now() - interval '31 days' where id = $1`,
        [league.id],
      );
      const context = { leagueId: league.id, accountId: null, requestId: 'r-purge' };
      expect(await binRun(context, (tx) => purgeCommand(tx, new Date())), league.slug).toBe(true);
      purged.push(league.id);
      const left = await rowsOf(league.id);
      expect(
        Object.entries(left).filter(([, count]) => count > 0),
        league.slug,
      ).toEqual([]);
      const gone = await pglite.query('select 1 from leagues where id = $1', [league.id]);
      expect(gone.rows, league.slug).toHaveLength(0);
      for (const other of leagues) {
        if (purged.includes(other.id)) continue;
        expect(await rowsOf(other.id), `${other.slug} after ${league.slug}`).toEqual(
          before.get(other.id),
        );
      }
    }
  }, 300_000);
});
