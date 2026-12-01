// Knowing whether an email arrived, against the real database as the app's role (step
// 2.137, 0049): a job's email recorded twice is one delivery; a bounce marks it, blocks the
// address by its key (never the address itself) and is never overwritten; another league's
// delivery is not reached; lifting the block lets the address be emailed again.
// Every query's fence is also in ../isolation (email-deliveries-cases.test-helper.ts).
import type { PGlite } from '@electric-sql/pglite';
import { recordEmailOutcome, type EmailDeliveriesTx } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { emailAddressKey, liftEmailBlock, listUndeliveredInvitations } from '../queries/index.ts';
import { eraseAccount } from '../queries/erase-account.ts';
import { freshSchema, newAccount, newLeague, one } from '../schema/schema.test-helper.ts';
import { emailDeliveriesStore } from './email-deliveries-store.ts';
import { jobsStore } from './jobs-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let run: ReturnType<typeof commandTransaction<EmailDeliveriesTx>>;
let north: string;
let south: string;
const invitationId = '01900000-0000-7000-8000-00000000a001';
const jobId = '01900000-0000-7000-8000-00000000b001';
const address = 'Bounced.Person@example.test';

beforeAll(async () => {
  pglite = await freshSchema();
  north = (await newLeague(pglite)).leagueId;
  south = (await newLeague(pglite)).leagueId;
  db = createDatabase({ kind: 'pglite', pglite });
  run = commandTransaction(db, (scope) => ({
    jobs: jobsStore(scope),
    emailDeliveries: emailDeliveriesStore(scope),
  }));
}, 180_000);
afterAll(async () => {
  await db?.close();
  await pglite?.close();
});

const as = (leagueId: string) => ({ leagueId, accountId: null, requestId: 'r-1' });

async function rows() {
  const answer = await pglite.query<Record<string, unknown>>(
    `select league_id, job_id, address_key, service_message_id, status
       from email_deliveries order by created_at`,
  );
  return answer.rows;
}

describe('email deliveries', () => {
  it('records one delivery for a job run twice, by its address key only', async () => {
    const sent = (serviceMessageId: string) =>
      run(as(north), (tx) =>
        tx.emailDeliveries.recordSent({ jobId, invitationId, address, serviceMessageId }),
      );
    const first = await sent('made-up-1');
    const second = await sent('made-up-2');
    expect(second).toBe(first);
    expect(await rows()).toEqual([
      {
        league_id: north,
        job_id: jobId,
        address_key: emailAddressKey('bounced.person@example.test'),
        service_message_id: 'made-up-2',
        status: 'sent',
      },
    ]);
    const kept = await pglite.query(`select * from email_deliveries`);
    expect(JSON.stringify(kept.rows).toLowerCase()).not.toContain('bounced.person');
  });

  it('does not reach the delivery from another league', async () => {
    const callback = { leagueId: south, jobId, serviceMessageId: 'made-up-2' };
    expect(
      await run(as(south), (tx) => recordEmailOutcome(tx, { ...callback, outcome: 'bounced' })),
    ).toBe('unknown');
    expect(await run(as(south), (tx) => tx.emailDeliveries.blockOf(address))).toBe(null);
  });

  it('a callback for the job’s older email changes nothing', async () => {
    const old = { leagueId: north, jobId, serviceMessageId: 'made-up-1' };
    expect(
      await run(as(north), (tx) => recordEmailOutcome(tx, { ...old, outcome: 'bounced' })),
    ).toBe('unknown');
  });

  it('a bounce marks it, blocks the address everywhere, and is never overwritten', async () => {
    const callback = { leagueId: north, jobId, serviceMessageId: 'made-up-2' };
    const bounced = { ...callback, outcome: 'bounced' as const };
    expect(await run(as(north), (tx) => recordEmailOutcome(tx, bounced))).toBe('recorded');
    expect(await run(as(north), (tx) => recordEmailOutcome(tx, bounced))).toBe('unchanged');
    expect(
      await run(as(north), (tx) => recordEmailOutcome(tx, { ...callback, outcome: 'delivered' })),
    ).toBe('unchanged');
    expect((await rows())[0]?.['status']).toBe('bounced');
    // Blocked for every league: the address bounces wherever it is sent from.
    expect(
      await run(as(south), (tx) => tx.emailDeliveries.blockOf(' BOUNCED.person@example.test')),
    ).toBe('bounced');
    const blocked = await pglite.query(
      `select address_key, reason, league_id from email_status.blocked_addresses`,
    );
    expect(blocked.rows).toEqual([
      { address_key: emailAddressKey(address), reason: 'bounced', league_id: null },
    ]);
  });

  it('records a send refused for a blocked address, and lifts the block once fixed', async () => {
    const blockedJob = '01900000-0000-7000-8000-00000000b002';
    await run(as(north), (tx) =>
      tx.emailDeliveries.recordSent({
        jobId: blockedJob,
        invitationId,
        address,
        serviceMessageId: null,
      }),
    );
    expect((await rows()).at(-1)).toMatchObject({ job_id: blockedJob, status: 'blocked' });
    expect(
      (
        await pglite.query(`select blocked_for from email_deliveries where job_id = $1`, [
          blockedJob,
        ])
      ).rows,
    ).toEqual([{ blocked_for: 'bounced' }]);
    // Lifted as a confirmed change of email lifts it (changeOwnEmail, T-885).
    const lift = `select public.unblock_email_address($1) as removed`;
    expect((await pglite.query(lift, [emailAddressKey(address)])).rows).toEqual([
      { removed: true },
    ]);
    expect((await pglite.query(lift, [emailAddressKey(address)])).rows).toEqual([
      { removed: false },
    ]);
    expect(await run(as(north), (tx) => tx.emailDeliveries.blockOf(address))).toBe(null);
  });

  it('the app cannot read the blocked addresses but through the functions', async () => {
    await pglite.query(`set role app_user`);
    try {
      await expect(pglite.query(`select * from email_status.blocked_addresses`)).rejects.toThrow(
        /permission denied/,
      );
    } finally {
      await pglite.query(`reset role`);
    }
  });
});

describe('which leagues a block stops, and lifting one (S-251, fix 1)', () => {
  const sentFrom = async (leagueId: string, job: string, to: string, message: string) =>
    run(as(leagueId), (tx) =>
      tx.emailDeliveries.recordSent({
        jobId: job,
        invitationId,
        address: to,
        serviceMessageId: message,
      }),
    );
  const outcome = (leagueId: string, job: string, message: string, o: 'bounced' | 'complained') =>
    run(as(leagueId), (tx) =>
      recordEmailOutcome(tx, { leagueId, jobId: job, serviceMessageId: message, outcome: o }),
    );
  const blockIn = (leagueId: string, to: string) =>
    run(as(leagueId), (tx) => tx.emailDeliveries.blockOf(to));

  it('a complaint blocks only the league whose mail was complained about', async () => {
    const to = 'complains@example.test';
    await sentFrom(north, '01900000-0000-7000-8000-00000000c001', to, 'made-up-c1');
    expect(
      await outcome(north, '01900000-0000-7000-8000-00000000c001', 'made-up-c1', 'complained'),
    ).toBe('recorded');
    expect(await blockIn(north, to)).toBe('complained');
    expect(await blockIn(south, to)).toBe(null);
    // South's "Send again" lifts no complaint of north's; accepting south's link neither.
    expect(
      await withTransaction(db, { leagueId: south }, (scope) =>
        liftEmailBlock(scope, to, 'complained'),
      ),
    ).toBe(false);
    expect(
      await withTransaction(db, { leagueId: north }, (scope) =>
        liftEmailBlock(scope, to, 'bounced'),
      ),
    ).toBe(false);
    expect(await blockIn(north, to)).toBe('complained');
    // Accepting north's invitation by its link lifts north's complaint.
    expect(
      await withTransaction(db, { leagueId: north }, (scope) =>
        liftEmailBlock(scope, to, 'complained'),
      ),
    ).toBe(true);
    expect(await blockIn(north, to)).toBe(null);
  });

  it('a hard bounce blocks every league, until a "Send again" lifts it for one try', async () => {
    const to = 'broken@example.test';
    const job = '01900000-0000-7000-8000-00000000c002';
    await sentFrom(north, job, to, 'made-up-c2');
    await outcome(north, job, 'made-up-c2', 'bounced');
    expect(await blockIn(south, to)).toBe('bounced');
    expect(
      await withTransaction(db, { leagueId: south }, (scope) =>
        liftEmailBlock(scope, to, 'bounced'),
      ),
    ).toBe(true);
    expect(await blockIn(north, to)).toBe(null);
    // It bounces again: blocked again.
    const again = '01900000-0000-7000-8000-00000000c003';
    await sentFrom(south, again, to, 'made-up-c3');
    await outcome(south, again, 'made-up-c3', 'bounced');
    expect(await blockIn(north, to)).toBe('bounced');
  });

  it('running the job again never moves a bounced or complained delivery back (L5)', async () => {
    const job = '01900000-0000-7000-8000-00000000c002';
    const before = await pglite.query(
      `select id, status, status_at from email_deliveries where job_id = $1`,
      [job],
    );
    const id = await sentFrom(north, job, 'broken@example.test', 'made-up-c9');
    const after = await pglite.query(
      `select id, status, status_at from email_deliveries where job_id = $1`,
      [job],
    );
    expect(id).toBe(before.rows[0]?.['id' as never]);
    expect(after.rows).toEqual(before.rows);
    expect(before.rows).toMatchObject([{ status: 'bounced' }]);
  });

  it('the newest email of an invitation is the one sent last, whatever was called back later (L2)', async () => {
    const invitation = '01900000-0000-7000-8000-00000000a0d2';
    const older = '01900000-0000-7000-8000-00000000d001';
    const newer = '01900000-0000-7000-8000-00000000d002';
    const to = 'late-delivered@example.test';
    const send = (job: string, message: string | null) =>
      run(as(north), (tx) =>
        tx.emailDeliveries.recordSent({
          jobId: job,
          invitationId: invitation,
          address: to,
          serviceMessageId: message,
          blockedFor: 'complained',
        }),
      );
    await send(older, 'made-up-d1');
    await send(newer, null);
    const undelivered = () =>
      withTransaction(db, { leagueId: north }, (scope) => listUndeliveredInvitations(scope));
    expect((await undelivered()).filter((u) => u.invitationId === invitation)).toEqual([
      { invitationId: invitation, reason: 'complained' },
    ]);
    await run(as(north), (tx) =>
      recordEmailOutcome(tx, {
        leagueId: north,
        jobId: older,
        serviceMessageId: 'made-up-d1',
        outcome: 'delivered',
      }),
    );
    expect((await undelivered()).filter((u) => u.invitationId === invitation)).toEqual([
      { invitationId: invitation, reason: 'complained' },
    ]);
  });

  it('erasing an account removes its address’s key: its blocks go, its deliveries stay keyless (M2)', async () => {
    const to = 'Erased.Person@example.test';
    const key = emailAddressKey(to);
    const accountId = await newAccount(pglite, 'erased.person@example.test');
    const job = '01900000-0000-7000-8000-00000000e001';
    await sentFrom(south, job, to, 'made-up-e1');
    await outcome(south, job, 'made-up-e1', 'complained');
    const other = '01900000-0000-7000-8000-00000000e002';
    await sentFrom(north, other, to, 'made-up-e2');
    await outcome(north, other, 'made-up-e2', 'bounced');
    const count = async (sqlText: string) =>
      (await pglite.query<{ n: number }>(sqlText, [key])).rows[0]?.n;
    expect(
      await count(
        `select count(*)::int as n from email_status.blocked_addresses where address_key = $1`,
      ),
    ).toBe(2);
    expect(await withTransaction(db, { accountId }, (scope) => eraseAccount(scope))).toBe('erased');
    expect(
      await count(
        `select count(*)::int as n from email_status.blocked_addresses where address_key = $1`,
      ),
    ).toBe(0);
    expect(
      await count(`select count(*)::int as n from email_deliveries where address_key = $1`),
    ).toBe(0);
    const kept = await pglite.query(
      `select status, address_key from email_deliveries where job_id in ($1, $2) order by job_id`,
      [job, other],
    );
    expect(kept.rows).toEqual([
      { status: 'complained', address_key: null },
      { status: 'bounced', address_key: null },
    ]);
  });

  // Fix 2, M1: a bounce called back after the erasure is recorded and answered, and blocks
  // nothing (the row has no key left).
  it('a bounce called back after the erasure is recorded, and blocks nothing (M1)', async () => {
    const to = 'erased.later@example.test';
    const accountId = await newAccount(pglite, to);
    const job = '01900000-0000-7000-8000-00000000e101';
    await sentFrom(north, job, to, 'made-up-e101');
    expect(await withTransaction(db, { accountId }, (scope) => eraseAccount(scope))).toBe('erased');
    expect(await outcome(north, job, 'made-up-e101', 'bounced')).toBe('recorded');
    const row = await pglite.query(
      `select status, address_key from email_deliveries where job_id = $1`,
      [job],
    );
    expect(row.rows).toEqual([{ status: 'bounced', address_key: null }]);
    const blocks = await pglite.query(
      `select 1 from email_status.blocked_addresses where address_key = $1`,
      [emailAddressKey(to)],
    );
    expect(blocks.rows).toEqual([]);
  });

  // Fix 2, M3 at the store: a row recorded with no address (the invitation was erased
  // while its email was on the way) keeps no key, and its bounce blocks nothing.
  it('a delivery recorded with no address keeps no key; its bounce blocks nothing (M3)', async () => {
    const job = '01900000-0000-7000-8000-00000000e201';
    await run(as(north), (tx) =>
      tx.emailDeliveries.recordSent({
        jobId: job,
        invitationId,
        address: null,
        serviceMessageId: 'made-up-e201',
      }),
    );
    const before = await pglite.query<{ n: number }>(
      `select count(*)::int as n from email_status.blocked_addresses`,
    );
    expect(await outcome(north, job, 'made-up-e201', 'complained')).toBe('recorded');
    const after = await pglite.query<{ n: number }>(
      `select count(*)::int as n from email_status.blocked_addresses`,
    );
    expect(after.rows[0]?.n).toBe(before.rows[0]?.n);
    const row = await pglite.query(`select address_key from email_deliveries where job_id = $1`, [
      job,
    ]);
    expect(row.rows).toEqual([{ address_key: null }]);
  });

  // Fix 2, M4: an invitation the account accepted may have been sent to another address
  // (accepting does not compare addresses); its delivery rows lose their key too.
  it('erasure also empties the keys of the invitations the account accepted (M4)', async () => {
    const accountId = await newAccount(pglite, 'accepter@example.test');
    const sentTo = 'Work.Address@example.test';
    const { id: accepted } = await one<{ id: string }>(
      pglite,
      `insert into invitations (league_id, email, role, token_hash, expires_at,
                                accepted_by_account_id, accepted_at)
       values ($1, $2, 'editor', $3, now() + interval '7 days', $4, now()) returning id`,
      [north, sentTo, 'f'.repeat(64), accountId],
    );
    const job = '01900000-0000-7000-8000-00000000e301';
    await run(as(north), (tx) =>
      tx.emailDeliveries.recordSent({
        jobId: job,
        invitationId: accepted,
        address: sentTo,
        serviceMessageId: 'made-up-e301',
      }),
    );
    expect(await withTransaction(db, { accountId }, (scope) => eraseAccount(scope))).toBe('erased');
    const row = await pglite.query(`select address_key from email_deliveries where job_id = $1`, [
      job,
    ]);
    expect(row.rows).toEqual([{ address_key: null }]);
  });
});
