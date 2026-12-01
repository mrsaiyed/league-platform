// The email service's callbacks (step 2.137, T7 §2 `email.status`, §6, T-865): each one
// proved by its signature before anything in it is believed.
//
// The scheme is the one our email service signs its callbacks with (Standard Webhooks, as
// Resend sends them): three headers, `webhook-id`, `webhook-timestamp` and
// `webhook-signature` (or the same with `svix-` in front), and the signature
// `v1,<base64 HMAC-SHA256>` of `<id>.<timestamp>.<body>` under the secret the service
// gave (`whsec_<base64>`). A message more than five minutes from our clock, either way, is
// refused, so an old one recorded by someone cannot be played again later. Built on
// node:crypto, no vendor library; no real vendor account is ever used in tests (T-201):
// they sign their own made-up messages with signEmailCallback.
//
// What is believed, once proved: the event's type, the service's id for the email, and
// the two tags our job put on it (leagueId and jobId). A bounce counts only when it is
// permanent (a hard bounce, N-10); a soft one is ignored, as is any other event.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { EmailCallback, EmailCallbackChecker, EmailOutcome } from '@srleagues/core';

export type EmailCallbacksOptions = {
  /** The signing secret the email service gave, `whsec_` and base64. */
  readonly secret: string;
  readonly now?: () => Date;
};

/** Five minutes, either way. */
const toleranceSeconds = 5 * 60;
const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function keyOf(secret: string): Buffer {
  const base64 = secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret;
  const key = Buffer.from(base64, 'base64');
  if (key.length < 16) throw new TypeError('The email callback secret is not a whsec_ key.');
  return key;
}

function signatureOf(key: Buffer, id: string, timestamp: string, body: string): string {
  return createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
}

function header(
  headers: { readonly get: (name: string) => string | null },
  name: string,
): string | null {
  return headers.get(`webhook-${name}`) ?? headers.get(`svix-${name}`);
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The tags as the service sends them back: an object of names, or a list of { name, value }. */
function tagsOf(value: unknown): Record<string, string> {
  const tags: Record<string, string> = {};
  if (Array.isArray(value)) {
    for (const tag of value) {
      if (isRecord(tag) && typeof tag['name'] === 'string' && typeof tag['value'] === 'string') {
        tags[tag['name']] = tag['value'];
      }
    }
  } else if (isRecord(value)) {
    for (const [name, tag] of Object.entries(value)) if (typeof tag === 'string') tags[name] = tag;
  }
  return tags;
}

function outcomeOf(type: unknown, data: Record<string, unknown>): EmailOutcome | null {
  if (type === 'email.delivered') return 'delivered';
  if (type === 'email.complained') return 'complained';
  if (type === 'email.bounced') {
    const bounce = data['bounce'];
    return isRecord(bounce) && bounce['type'] === 'Permanent' ? 'bounced' : null;
  }
  return null;
}

export function emailCallbacks(options: EmailCallbacksOptions): EmailCallbackChecker {
  const key = keyOf(options.secret);
  const now = options.now ?? (() => new Date());
  return {
    check: (body, headers) => {
      const id = header(headers, 'id');
      const timestamp = header(headers, 'timestamp');
      const signatures = header(headers, 'signature');
      if (id === null || timestamp === null || signatures === null) return { kind: 'refused' };
      if (!/^\d{1,12}$/.test(timestamp)) return { kind: 'refused' };
      const age = Math.abs(now().getTime() / 1000 - Number(timestamp));
      if (age > toleranceSeconds) return { kind: 'refused' };
      const expected = signatureOf(key, id, timestamp, body);
      const proved = signatures
        .split(' ')
        .some((one) => one.startsWith('v1,') && sameText(one.slice(3), expected));
      if (!proved) return { kind: 'refused' };

      let message: unknown;
      try {
        message = JSON.parse(body);
      } catch {
        return { kind: 'ignored' };
      }
      if (!isRecord(message) || !isRecord(message['data'])) return { kind: 'ignored' };
      const data = message['data'];
      const outcome = outcomeOf(message['type'], data);
      const tags = tagsOf(data['tags']);
      const serviceMessageId = data['email_id'];
      const leagueId = tags['leagueId'];
      const jobId = tags['jobId'];
      if (
        outcome === null ||
        typeof serviceMessageId !== 'string' ||
        serviceMessageId.length === 0 ||
        serviceMessageId.length > 200 ||
        leagueId === undefined ||
        jobId === undefined ||
        !uuidShape.test(leagueId) ||
        !uuidShape.test(jobId)
      ) {
        return { kind: 'ignored' };
      }
      const callback: EmailCallback = {
        leagueId: leagueId.toLowerCase(),
        jobId: jobId.toLowerCase(),
        serviceMessageId,
        outcome,
      };
      return { kind: 'callback', callback };
    },
  };
}

/**
 * The stand-in for the email service in tests (T-201): signs a made-up callback the way
 * the service does, and returns the headers to send with it.
 */
export function signEmailCallback(
  secret: string,
  body: string,
  sent: { readonly id: string; readonly at: Date },
): Record<string, string> {
  const timestamp = String(Math.floor(sent.at.getTime() / 1000));
  return {
    'webhook-id': sent.id,
    'webhook-timestamp': timestamp,
    'webhook-signature': `v1,${signatureOf(keyOf(secret), sent.id, timestamp, body)}`,
  };
}
