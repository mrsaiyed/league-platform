// changeOwnEmail and emailFreeForOwnAccount (T-73, T-458, 0032): only the account set for the
// transaction; another account's address is "not free" and "taken", changing nothing; the
// web app's user still cannot write accounts.email itself.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newAccount, newLeague, one } from '../schema/schema.test-helper.ts';
import { changeOwnEmail } from './change-own-email.ts';
import { emailAddressBlocked } from './email-address-blocked.ts';
import { emailAddressKey } from '../db/email-address-key.ts';
import { emailFreeForOwnAccount } from './email-free-for-own-account.ts';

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

const emailOf = async (id: string) =>
  (await one<{ email: string }>(pglite, 'select email from accounts where id = $1', [id])).email;
const change = (accountId: string, email: string) =>
  withTransaction(db, { accountId }, (scope) => changeOwnEmail(scope, email));
const free = (accountId: string, email: string) =>
  withTransaction(db, { accountId }, (scope) => emailFreeForOwnAccount(scope, email));

describe('a change of email in our own records (0032)', () => {
  it("moves the account set's address, and only that account's", async () => {
    const ana = await newAccount(pglite, 'ana@example.test');
    const bo = await newAccount(pglite, 'bo@example.test');
    expect(await free(ana, 'ana.new@example.test')).toBe(true);
    expect(await free(ana, 'ANA@example.test')).toBe(true);
    expect(await change(ana, 'ana.new@example.test')).toBe('changed');
    expect(await emailOf(ana)).toBe('ana.new@example.test');
    expect(await emailOf(bo)).toBe('bo@example.test');
  });

  it("another account's address, in any case, is not free and taken: nothing changes", async () => {
    const cy = await newAccount(pglite, 'cy@example.test');
    await newAccount(pglite, 'dee@example.test');
    expect(await free(cy, 'DEE@example.test')).toBe(false);
    expect(await change(cy, 'Dee@Example.test')).toBe('taken');
    expect(await emailOf(cy)).toBe('cy@example.test');
  });

  // N-10 "until fixed", S-251: the code that confirmed the change arrived at the new
  // address, so a block on it is lifted; a refused change lifts nothing.
  it('lifts the block on the address it moves to, and only on a change made', async () => {
    const fay = await newAccount(pglite, 'fay@example.test');
    await newAccount(pglite, 'gus@example.test');
    for (const address of ['fay.new@example.test', 'gus@example.test']) {
      await pglite.query('select public.block_email_address($1, $2)', [
        emailAddressKey(address),
        'bounced',
      ]);
    }
    const blocked = (address: string) =>
      withTransaction(db, { accountId: fay }, (scope) => emailAddressBlocked(scope, address));
    expect(await change(fay, 'Gus@example.test')).toBe('taken');
    // Which block (fix 1): a hard bounce's, or none.
    expect(await blocked('gus@example.test')).toBe('bounced');
    expect(await blocked('fay.new@example.test')).toBe('bounced');
    expect(await change(fay, 'Fay.New@example.test')).toBe('changed');
    expect(await blocked('fay.new@example.test')).toBe(null);
    expect(await blocked('gus@example.test')).toBe('bounced');
  });

  it('refuses an address on .invalid, and a transaction with no account', async () => {
    const eve = await newAccount(pglite, 'eve@example.test');
    await expect(change(eve, 'eve@gone.invalid')).rejects.toThrow();
    await expect(
      withTransaction(db, {}, (scope) => changeOwnEmail(scope, 'x@example.test')),
    ).rejects.toThrow('needs a transaction opened for an account');
    await expect(
      pglite.query("select public.change_own_email('x@example.test')"),
    ).rejects.toThrow();
    expect(await emailOf(eve)).toBe('eve@example.test');
  });

  // T-875 (step 2.137 fix 2, M4): the address held before the change stops being kept as a
  // key by delivery rows, except in a league where a pending invitation is still to it.
  it('empties the former address’s delivery keys, but where a pending invitation uses it', async () => {
    const former = 'Hal@example.test';
    const hal = await newAccount(pglite, 'hal@example.test');
    const quiet = (await newLeague(pglite)).leagueId;
    const invited = (await newLeague(pglite)).leagueId;
    await pglite.query(
      `insert into invitations (league_id, email, role, token_hash, expires_at)
       values ($1, $2, 'editor', $3, now() + interval '7 days')`,
      [invited, former, 'e'.repeat(64)],
    );
    for (const [leagueId, job] of [
      [quiet, '01900000-0000-7000-8000-00000000d301'],
      [invited, '01900000-0000-7000-8000-00000000d302'],
    ] as const) {
      await pglite.query(
        `insert into email_deliveries
           (league_id, job_id, kind, invitation_id, address_key, service_message_id, status)
         values ($1, $2, 'invitation', $3, $4, 'made-up', 'sent')`,
        [leagueId, job, '01900000-0000-7000-8000-00000000d3ff', emailAddressKey(former)],
      );
    }
    const keys = async () =>
      (
        await pglite.query<{ league_id: string; address_key: string | null }>(
          `select league_id, address_key from email_deliveries
            where job_id in ('01900000-0000-7000-8000-00000000d301',
                             '01900000-0000-7000-8000-00000000d302')`,
        )
      ).rows;
    // A change of case only: the account still holds the address, nothing is emptied.
    expect(await change(hal, 'HAL@example.test')).toBe('changed');
    expect((await keys()).every((row) => row.address_key !== null)).toBe(true);
    expect(await change(hal, 'hal.new@example.test')).toBe('changed');
    expect(await keys()).toEqual(
      expect.arrayContaining([
        { league_id: quiet, address_key: null },
        { league_id: invited, address_key: emailAddressKey(former) },
      ]),
    );
    await expect(
      pglite.query("select public.forget_former_email_key('x@example.test')"),
    ).rejects.toThrow();
  });
});
