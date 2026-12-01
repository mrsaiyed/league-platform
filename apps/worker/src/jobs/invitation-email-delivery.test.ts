// A delivery row for every invitation email (step 2.137, N-10, T-863): the job run twice
// records one delivery; a recorded hard bounce marks the invitation's delivery and stops
// the next send. On the in-memory stand-in for one league, with the real commands.
import { invite, recordEmailOutcome, resendInvitation, type Job } from '@srleagues/core';
import { captureEmail, createPageCacheOff } from '@srleagues/providers';
import { describe, expect, it } from 'vitest';
import { jobHandlers } from './job-handlers.ts';
import { leagueId, memoryLeague, ownerId } from './memory-league.test-helper.ts';

const address = 'new.helper@example.test';

async function invited(duringSend: (made: ReturnType<typeof memoryLeague>) => void = () => {}) {
  const made = memoryLeague();
  const captured = captureEmail();
  const email: typeof captured = {
    ...captured,
    send: async (message) => {
      const sent = await captured.send(message);
      duringSend(made);
      return sent;
    },
  };
  const result = await invite(made.as(ownerId), { email: address, role: 'editor' }, made.deps);
  if (!result.ok) throw new Error('not invited');
  const handler = jobHandlers({
    transaction: made.transaction,
    email,
    deletedLeague: { isDeleted: async () => false, onSkipped: () => {} },
    siteOrigin: 'https://leagues.example.test',
    sendingAddress: 'leagues@mail.example.test',
    pageCache: createPageCacheOff(),
  })['email.send'];
  if (handler === undefined) throw new Error('no email.send handler');
  let attempt = 0;
  const runJob = (job: Job, id: string) => handler({ id, ...job, attempt: ++attempt });
  const [recorded] = made.db.jobs;
  if (recorded === undefined) throw new Error('no job recorded');
  return { ...made, email, invitationId: result.value.invitationId, recorded, runJob };
}

const firstJobId = '01900000-0000-7000-8000-0000000000f1';
const secondJobId = '01900000-0000-7000-8000-0000000000f2';

describe('the invitation email and its delivery row', () => {
  it('records one delivery when the job runs twice, its newest email, with its tags', async () => {
    const { db, email, recorded, runJob, invitationId } = await invited();
    await runJob(recorded, firstJobId);
    await runJob(recorded, firstJobId);
    const [first, second] = email.messages();
    expect(second?.tags).toEqual({ leagueId, jobId: firstJobId });
    expect(first?.id).not.toBe(second?.id);
    expect(db.mail.deliveries).toEqual([
      expect.objectContaining({
        jobId: firstJobId,
        invitationId,
        serviceMessageId: second?.id,
        status: 'sent',
      }),
    ]);
  });

  it('a recorded hard bounce marks the delivery and stops the next send', async () => {
    const { db, email, recorded, runJob, transaction, as, deps, invitationId } = await invited();
    await runJob(recorded, firstJobId);
    const [sent] = email.messages();
    if (sent === undefined) throw new Error('no email');
    const bounce = {
      leagueId,
      jobId: firstJobId,
      serviceMessageId: sent.id,
      outcome: 'bounced' as const,
    };
    const context = { leagueId, accountId: null, requestId: 'callback-1' };
    expect(await transaction(context, (tx) => recordEmailOutcome(tx, bounce))).toBe('recorded');
    // The same callback again changes nothing, nor does a later "delivered".
    expect(await transaction(context, (tx) => recordEmailOutcome(tx, bounce))).toBe('unchanged');
    expect(
      await transaction(context, (tx) =>
        recordEmailOutcome(tx, { ...bounce, outcome: 'delivered' }),
      ),
    ).toBe('unchanged');
    expect(db.mail.deliveries[0]?.status).toBe('bounced');
    expect(db.mail.blocked).toEqual([address]);

    // The admin sends it again: the new job sends nothing, makes no link, and says blocked.
    const resent = await resendInvitation(as(ownerId), { invitationId }, deps);
    expect(resent.ok).toBe(true);
    const hash = db.state.invitations[0]?.tokenHash;
    const again = db.jobs.at(-1);
    if (again === undefined || again === recorded) throw new Error('no second job');
    await runJob(again, secondJobId);
    expect(email.messages()).toHaveLength(1);
    expect(db.state.invitations[0]?.tokenHash).toBe(hash);
    expect(db.mail.deliveries.at(-1)).toMatchObject({
      jobId: secondJobId,
      serviceMessageId: null,
      status: 'blocked',
    });

    // Once its owner fixed it (a confirmed change of email lifts the block, changeOwnEmail,
    // T-885), the address is emailed again.
    expect(db.mail.blocked).toContain(address.toLowerCase());
    db.mail.blocked = db.mail.blocked.filter((a) => a !== address.toLowerCase());
    await runJob(again, secondJobId);
    expect(email.messages()).toHaveLength(2);
    expect(db.mail.deliveries.at(-1)).toMatchObject({ jobId: secondJobId, status: 'sent' });
  });

  it('a callback for another job or another message records nothing', async () => {
    const { db, email, recorded, runJob, transaction } = await invited();
    await runJob(recorded, firstJobId);
    const sentId = email.messages()[0]?.id ?? '';
    const context = { leagueId, accountId: null, requestId: 'callback-2' };
    for (const callback of [
      { leagueId, jobId: secondJobId, serviceMessageId: sentId, outcome: 'bounced' as const },
      { leagueId, jobId: firstJobId, serviceMessageId: 'other', outcome: 'bounced' as const },
    ]) {
      expect(await transaction(context, (tx) => recordEmailOutcome(tx, callback))).toBe('unknown');
    }
    expect(db.mail.blocked).toEqual([]);
  });

  // Fix 2, M3: the account of the address is erased while its email is on the way (0049's
  // erase_account empties the invitation's address and cancels it, and the keys of the rows
  // already there). The row the job then records keeps no key, so a bounce blocks nothing.
  it('an erasure during the send leaves a keyless row: a later bounce blocks no address', async () => {
    const { db, email, recorded, runJob, transaction } = await invited((made) => {
      const invitation = made.db.state.invitations[0];
      if (invitation === undefined) throw new Error('no invitation');
      made.db.state.invitations[0] = {
        ...invitation,
        email: `${invitation.id}@erased.invalid`,
        cancelled: true,
      };
    });
    await runJob(recorded, firstJobId);
    const sentId = email.messages()[0]?.id;
    if (sentId === undefined) throw new Error('no email');
    expect(db.mail.deliveries).toEqual([
      expect.objectContaining({ jobId: firstJobId, address: null, status: 'sent' }),
    ]);
    const context = { leagueId, accountId: null, requestId: 'callback-3' };
    const bounce = {
      leagueId,
      jobId: firstJobId,
      serviceMessageId: sentId,
      outcome: 'bounced' as const,
    };
    expect(await transaction(context, (tx) => recordEmailOutcome(tx, bounce))).toBe('recorded');
    expect(db.mail.deliveries[0]?.status).toBe('bounced');
    expect(db.mail.blocked).toEqual([]);
  });
});
