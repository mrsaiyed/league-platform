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
import { emailAddressKey } from '../queries/index.ts';
import { freshSchema, newLeague } from '../schema/schema.test-helper.ts';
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
    expect(await run(as(south), (tx) => tx.emailDeliveries.isBlocked(address))).toBe(false);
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
      await run(as(south), (tx) => tx.emailDeliveries.isBlocked(' BOUNCED.person@example.test')),
    ).toBe(true);
    const blocked = await pglite.query(
      `select address_key, reason from email_status.blocked_addresses`,
    );
    expect(blocked.rows).toEqual([{ address_key: emailAddressKey(address), reason: 'bounced' }]);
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
    expect(await run(as(north), (tx) => tx.emailDeliveries.unblock(address))).toBe(true);
    expect(await run(as(north), (tx) => tx.emailDeliveries.unblock(address))).toBe(false);
    expect(await run(as(north), (tx) => tx.emailDeliveries.isBlocked(address))).toBe(false);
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
