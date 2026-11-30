// T-720: the net under the lock order. A real 40P01 is raised inside a real transaction
// (PGlite, the app's own login), as PostgreSQL raises it when it breaks a deadlock, so the
// code is proved to come through the driver and withTransaction as the helper reads it.
import type { PGlite } from '@electric-sql/pglite';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshSchema, newAccount } from '../schema/schema.test-helper.ts';
import { createDatabase } from './create-database.ts';
import type { DatabaseHandle } from './database-handle.ts';
import { isDeadlock, onceMoreOnDeadlock } from './once-more-on-deadlock.ts';
import { transactionOf } from './transaction-scope.ts';
import { withTransaction } from './with-transaction.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let account: string;
beforeAll(async () => {
  pglite = await freshSchema();
  account = await newAccount(pglite);
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

/** A transaction that meets a deadlock its first `deadlocks` runs, then answers `done`. */
function transactionDeadlocking(deadlocks: number) {
  const runs = { count: 0 };
  const run = () =>
    withTransaction(db, { accountId: account }, async (scope) => {
      runs.count += 1;
      if (runs.count <= deadlocks) {
        await sql`do $$ begin
          raise exception 'deadlock detected' using errcode = 'deadlock_detected';
        end $$`.execute(transactionOf(scope));
      }
      return 'done' as const;
    });
  return { runs, run };
}

describe('onceMoreOnDeadlock (T-720)', () => {
  it('reads the 40P01 the database raised through the driver and the transaction', async () => {
    const { run } = transactionDeadlocking(1);
    const thrown = await run().then(
      () => undefined,
      (fault: unknown) => fault,
    );
    expect(isDeadlock(thrown)).toBe(true);
    expect(isDeadlock(new Error('another fault'))).toBe(false);
    expect(isDeadlock({ code: '40001' })).toBe(false);
    expect(isDeadlock(new Error('wrapped', { cause: { code: '40P01' } }))).toBe(true);
  });

  it('runs the transaction once more after one deadlock, which then answers', async () => {
    const { runs, run } = transactionDeadlocking(1);
    expect(await onceMoreOnDeadlock(run)).toBe('done');
    expect(runs.count).toBe(2);
  });

  it('answers changed-at-once after a second deadlock, and runs no third time', async () => {
    const { runs, run } = transactionDeadlocking(5);
    expect(await onceMoreOnDeadlock(run)).toBe('changed-at-once');
    expect(runs.count).toBe(2);
  });

  it('runs once with no deadlock, and throws any other fault as it is, unrepeated', async () => {
    const { runs, run } = transactionDeadlocking(0);
    expect(await onceMoreOnDeadlock(run)).toBe('done');
    expect(runs.count).toBe(1);
    let tries = 0;
    const other = onceMoreOnDeadlock(async () => {
      tries += 1;
      throw new Error('another fault');
    });
    await expect(other).rejects.toThrow('another fault');
    expect(tries).toBe(1);
  });
});
