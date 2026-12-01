// The email service's callback address (step 2.137): a forged callback is refused and
// records nothing; a signed one is recorded once; an answer carries nothing of the message.
// Signed with a made-up key by providers' stand-in, never a real vendor account (T-201).
import type { EmailCallback, EmailOutcomeRecorded } from '@srleagues/core';
import { emailCallbacks, signEmailCallback } from '@srleagues/providers';
import { describe, expect, it } from 'vitest';
import { emailStatusHandler } from './email-status.ts';

const secret = `whsec_${Buffer.from('made-up callback key for the web, tests only').toString('base64')}`;
const forger = `whsec_${Buffer.from('a forger made-up key, tests only, not ours').toString('base64')}`;
const leagueId = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const jobId = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a6c';
const body = JSON.stringify({
  type: 'email.bounced',
  data: { email_id: 'made-up-message-9', tags: { leagueId, jobId }, bounce: { type: 'Permanent' } },
});

function made(fail = false, result: EmailOutcomeRecorded = 'recorded') {
  const recorded: EmailCallback[] = [];
  const handler = emailStatusHandler({
    checker: emailCallbacks({ secret }),
    record: async (callback) => {
      if (fail) throw new Error('database down');
      recorded.push(callback);
      return result;
    },
  });
  const post = (key: string, text = body) =>
    handler(
      new Request('https://leagues.example.test/api/v1/email/status', {
        method: 'POST',
        body: text,
        headers: signEmailCallback(key, text, { id: 'msg_web_1', at: new Date() }),
      }),
    );
  return { recorded, handler, post };
}

describe('POST /api/v1/email/status', () => {
  it('refuses a forged callback with 401 and records nothing', async () => {
    const { recorded, post } = made();
    const answer = await post(forger);
    expect(answer.status).toBe(401);
    const text = await answer.text();
    expect(text).not.toContain('made-up-message-9');
    expect(recorded).toEqual([]);
  });

  it('refuses an unsigned one', async () => {
    const { recorded, handler } = made();
    const answer = await handler(
      new Request('https://leagues.example.test/api/v1/email/status', { method: 'POST', body }),
    );
    expect(answer.status).toBe(401);
    expect(recorded).toEqual([]);
  });

  it('records a signed hard bounce in the league its tags name', async () => {
    const { recorded, post } = made();
    const answer = await post(secret);
    expect(answer.status).toBe(200);
    expect(recorded).toEqual([
      { leagueId, jobId, serviceMessageId: 'made-up-message-9', outcome: 'bounced' },
    ]);
  });

  it('answers 500 when it could not record, so the service tries again', async () => {
    const { post } = made(true);
    const answer = await post(secret);
    expect(answer.status).toBe(500);
    expect(await answer.text()).not.toContain('database down');
  });

  it('answers 200 and records nothing for a soft bounce', async () => {
    const { recorded, post } = made();
    const soft = body.replace('Permanent', 'Transient');
    expect((await post(secret, soft)).status).toBe(200);
    expect(recorded).toEqual([]);
  });

  it('answers 503 for a delivery not written yet, so the service sends it again (fix 1, L1)', async () => {
    const { post } = made(false, 'unknown');
    const answer = await post(secret);
    expect(answer.status).toBe(503);
    expect(await answer.text()).not.toContain('made-up-message-9');
  });

  it('answers 200 for the same outcome again', async () => {
    const { post } = made(false, 'unchanged');
    expect((await post(secret)).status).toBe(200);
  });
});
