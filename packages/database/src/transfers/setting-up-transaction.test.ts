// A transfer's write marks the league set up in its own transaction (step 2.269, fix 3, H2
// and Low 5): a write that succeeds marks it once, a write that fails leaves no mark.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { freshSchema, newLeague, one } from '../schema/schema.test-helper.ts';
import { activityLogStore } from '../stores/activity-log-store.ts';
import { jobsStore } from '../stores/jobs-store.ts';
import { settingUpTransaction } from './setting-up-transaction.ts';

let pglite: PGlite;
let db: DatabaseHandle;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const leagueRow = async (leagueId: string) =>
  await one<{ set_up: boolean; version: number }>(
    pglite,
    'select set_up_at is not null as set_up, version from leagues where id = $1',
    [leagueId],
  );

describe('settingUpTransaction', () => {
  it('a write that fails inside it leaves the league not set up', async () => {
    const { leagueId } = await newLeague(pglite);
    const run = settingUpTransaction(db, (scope) => ({
      jobs: jobsStore(scope),
      activity: activityLogStore(scope),
    }));
    const context = { leagueId, accountId: null, requestId: 'test' };
    await expect(
      run(context, async () => {
        await Promise.resolve();
        throw new Error('the write failed');
      }),
    ).rejects.toThrow('the write failed');
    expect((await leagueRow(leagueId)).set_up).toBe(false);
  });

  it('a write that succeeds marks it set up, once', async () => {
    const { leagueId } = await newLeague(pglite);
    const run = settingUpTransaction(db, (scope) => ({
      jobs: jobsStore(scope),
      activity: activityLogStore(scope),
    }));
    const context = { leagueId, accountId: null, requestId: 'test' };
    expect(await run(context, async () => Promise.resolve('done'))).toBe('done');
    const marked = await leagueRow(leagueId);
    expect(marked.set_up).toBe(true);
    await run(context, async () => Promise.resolve('again'));
    expect(await leagueRow(leagueId)).toEqual(marked);
  });
});
