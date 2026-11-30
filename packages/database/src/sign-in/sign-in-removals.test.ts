// claimSignInRemovals and settleSignInRemoval (T-695): run as app_user with no league and
// no account set, the claim holds a row from a second claim, and removed ends it.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { freshSchema } from '../schema/schema.test-helper.ts';
import {
  claimSignInRemovals,
  settleSignInRemoval,
  signInRemovalsWaiting,
} from './sign-in-removals.ts';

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

describe('the sign-in users to remove (T-695)', () => {
  it('claimed once, tried again later, and removed ends it', async () => {
    const userId = crypto.randomUUID();
    await pglite.query('insert into sign_in.users_to_remove (user_id) values ($1)', [userId]);
    const [taken] = await claimSignInRemovals(db, 10, 300);
    expect(taken).toEqual({ removalId: expect.any(String), userId, attempt: 1, linked: false });
    expect(await signInRemovalsWaiting(db)).toBe(1);
    expect(await claimSignInRemovals(db, 10, 300)).toEqual([]);
    await settleSignInRemoval(db, taken?.removalId ?? '', false, 'not_removed');
    await pglite.query('update sign_in.users_to_remove set run_after = now()');
    const [again] = await claimSignInRemovals(db, 10, 300);
    expect(again?.attempt).toBe(2);
    await settleSignInRemoval(db, again?.removalId ?? '', true, 'removed');
    const left = await pglite.query('select 1 from sign_in.users_to_remove');
    expect(left.rows).toEqual([]);
    expect(await signInRemovalsWaiting(db)).toBe(0);
  });

  it('a user a live account is still linked to is claimed as linked (T-699)', async () => {
    const userId = crypto.randomUUID();
    await pglite.query('insert into sign_in.users_to_remove (user_id) values ($1)', [userId]);
    await pglite.query(
      "insert into accounts (email, sign_in_id) values ('still-linked@example.test', $1)",
      [userId],
    );
    const [taken] = await claimSignInRemovals(db, 10, 300);
    expect(taken).toEqual({ removalId: expect.any(String), userId, attempt: 1, linked: true });
    await pglite.query('delete from sign_in.users_to_remove');
  });
});
