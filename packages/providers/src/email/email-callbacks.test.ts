// The email service's callbacks are believed only when their signature proves them
// (step 2.137, T-865). Made-up messages signed here, never a real vendor account (T-201).
import { describe, expect, it } from 'vitest';
import { emailCallbacks, signEmailCallback } from './email-callbacks.ts';

const secret = `whsec_${Buffer.from('made-up callback key, tests only').toString('base64')}`;
const otherSecret = `whsec_${Buffer.from('another made-up key, tests only').toString('base64')}`;
const at = new Date('2026-12-01T12:00:00Z');
const leagueId = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const jobId = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a6c';
const checker = emailCallbacks({ secret, now: () => at });

function bodyOf(type: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type,
    created_at: at.toISOString(),
    data: { email_id: 'made-up-message-1', tags: { leagueId, jobId }, ...extra },
  });
}

function headersOf(values: Record<string, string>) {
  const map = new Map(Object.entries(values).map(([name, value]) => [name.toLowerCase(), value]));
  return { get: (name: string) => map.get(name.toLowerCase()) ?? null };
}

function check(body: string, signed = signEmailCallback(secret, body, { id: 'msg_1', at })) {
  return checker.check(body, headersOf(signed));
}

describe('emailCallbacks', () => {
  it('believes a signed hard bounce, delivery and complaint', () => {
    expect(check(bodyOf('email.bounced', { bounce: { type: 'Permanent' } }))).toEqual({
      kind: 'callback',
      callback: { leagueId, jobId, serviceMessageId: 'made-up-message-1', outcome: 'bounced' },
    });
    expect(check(bodyOf('email.delivered'))).toMatchObject({
      callback: { outcome: 'delivered' },
    });
    expect(check(bodyOf('email.complained'))).toMatchObject({
      callback: { outcome: 'complained' },
    });
  });

  it('takes the tags as a list of names and values too', () => {
    const body = JSON.stringify({
      type: 'email.delivered',
      data: {
        email_id: 'm',
        tags: [
          { name: 'leagueId', value: leagueId },
          { name: 'jobId', value: jobId },
        ],
      },
    });
    expect(check(body)).toMatchObject({ kind: 'callback', callback: { leagueId, jobId } });
  });

  it('refuses a forged callback: signed with another key', () => {
    const body = bodyOf('email.bounced', { bounce: { type: 'Permanent' } });
    expect(check(body, signEmailCallback(otherSecret, body, { id: 'msg_1', at }))).toEqual({
      kind: 'refused',
    });
  });

  it('refuses a body changed after it was signed', () => {
    const signed = signEmailCallback(secret, bodyOf('email.delivered'), { id: 'msg_1', at });
    const changed = bodyOf('email.bounced', { bounce: { type: 'Permanent' } });
    expect(check(changed, signed)).toEqual({ kind: 'refused' });
  });

  it('refuses one with no signature, another id, or more than five minutes off', () => {
    const body = bodyOf('email.delivered');
    expect(checker.check(body, headersOf({}))).toEqual({ kind: 'refused' });
    const signed = signEmailCallback(secret, body, { id: 'msg_1', at });
    expect(check(body, { ...signed, 'webhook-id': 'msg_2' })).toEqual({ kind: 'refused' });
    const old = new Date(at.getTime() - 6 * 60 * 1000);
    expect(check(body, signEmailCallback(secret, body, { id: 'msg_1', at: old }))).toEqual({
      kind: 'refused',
    });
    const near = new Date(at.getTime() - 4 * 60 * 1000);
    expect(check(body, signEmailCallback(secret, body, { id: 'msg_1', at: near }))).toMatchObject({
      kind: 'callback',
    });
  });

  it('ignores a soft bounce, another event, and one without our tags', () => {
    expect(check(bodyOf('email.bounced', { bounce: { type: 'Transient' } }))).toEqual({
      kind: 'ignored',
    });
    expect(check(bodyOf('email.opened'))).toEqual({ kind: 'ignored' });
    expect(check(bodyOf('email.delivered', { tags: { leagueId } }))).toEqual({ kind: 'ignored' });
    expect(check('not json')).toEqual({ kind: 'ignored' });
  });

  it('will not start on a key too short to be one', () => {
    expect(() => emailCallbacks({ secret: 'whsec_c2hvcnQ=' })).toThrow(TypeError);
  });
});
