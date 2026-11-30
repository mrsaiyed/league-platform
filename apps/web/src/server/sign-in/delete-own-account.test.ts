// "Delete my account" on the sign-in stand-in (O-11, step 2.133 part 2): an account with
// no password (made with Google) keeps the password-again rule, signed in within the hour
// or sent to the password-again screen with nothing erased (T-70); and an erasure whose
// sign-in user could not be removed still stands, with a line for whoever puts it right
// (T-692).
import type { OwnAccountStore } from '@srleagues/core';
import {
  captureEmail,
  createLocalBotCheck,
  createLocalSignInStandIn,
  createSignInCodeCapture,
  type SignInService,
} from '@srleagues/providers';
import { onceMoreOnDeadlock } from '@srleagues/database';
import { describe, expect, it } from 'vitest';
import { cookieNames, type CookieJar } from './cookies.ts';
import { deleteOwnAccount, type DeleteOwnAccountDeps } from './delete-own-account.ts';
import type { Visit } from './device.ts';
import { knownDevicesUnder } from './known-device.ts';
import { screenUrl } from './problems.ts';
import { SignInNotAvailable } from './sign-in-gate.ts';
import { createSignInMail } from './sign-in-mail.ts';

const origin = 'http://localhost:3000';
const here = '192.0.2.10';
const at = new Date(Date.UTC(2026, 10, 29, 18));
const back = '/account';
const minutesAgo = (minutes: number) => new Date(at.getTime() - minutes * 60_000);

/** An account made on the stand-in, seen by us as one with no password (Google). */
async function setup(options: {
  signedInAt: Date;
  /** true: the service answers not removed; rejects: it throws; shut: signing in is shut. */
  removeFails?: true | 'rejects' | 'shut';
  /** The sign-out after the erasure throws (the service timed out). */
  signOutThrows?: boolean;
  /** The erasure's transaction is ended by this many deadlocks (40P01) first (T-720). */
  deadlocks?: number;
}) {
  const capture = createSignInCodeCapture();
  const { service } = createLocalSignInStandIn({
    environment: 'test',
    nodeEnv: 'test',
    codeSender: capture.sender,
    returnOrigins: [origin],
    now: () => at,
  });
  const email = 'ana@example.test';
  await service.startSignUp({ email, networkAddress: here });
  const proof = await service.verifyCode({
    email,
    code: capture.latestCodeFor(email) ?? '',
    networkAddress: here,
  });
  if (!proof.ok) throw new Error('no proof');
  const device = { deviceId: 'device-laptop-0000000001', label: 'Firefox', networkAddress: here };
  const made = await service.setPassword({
    proof: proof.value.proof,
    password: 'correct horse battery',
    device,
  });
  if (!made.ok) throw new Error('no account');

  const removed: string[] = [];
  const signOutFails = options.removeFails === 'shut' || options.signOutThrows === true;
  const signIn: SignInService = {
    ...service,
    ...(signOutFails
      ? {
          signOut: async () => {
            if (options.removeFails === 'shut') throw new SignInNotAvailable();
            throw new Error('the service timed out');
          },
        }
      : {}),
    removeUser: async ({ userId }) => {
      removed.push(userId);
      if (options.removeFails === 'rejects') throw new Error('the service timed out');
      if (options.removeFails === 'shut') throw new SignInNotAvailable();
      return options.removeFails === true
        ? { ok: false, error: { code: 'not-removed' } }
        : { ok: true, value: { removed: true } };
    },
  };
  const erased: string[] = [];
  let erasures = 0;
  const ownAccount: OwnAccountStore = {
    ownedLeagues: async () => ({ running: [], restorable: [] }),
    erase: async (accountId) => {
      erasures += 1;
      if (erasures <= (options.deadlocks ?? 0)) {
        throw Object.assign(new Error('deadlock detected'), { code: '40P01' });
      }
      erased.push(accountId);
      return { kind: 'erased', endedRestore: [] };
    },
  };
  const warned: string[] = [];
  const deps: DeleteOwnAccountDeps = {
    signIn,
    mail: createSignInMail({
      sender: captureEmail({ now: () => at }),
      fromAddress: 'hello@example.test',
      siteOrigin: origin,
      onNoticeFailed: () => undefined,
      now: () => at,
    }),
    botCheck: createLocalBotCheck({ appEnv: 'test' }),
    secureCookies: false,
    siteOrigin: origin,
    testCopy: false,
    now: () => at,
    knownDevices: knownDevicesUnder('made-up secret for tests'),
    ownAccount,
    onceMoreOnDeadlock,
    identify: async (accessToken) => {
      const known = await service.identify({ accessToken });
      if (!known.ok) throw new Error('not signed in');
      return {
        ok: true,
        value: {
          ...known.value,
          hasPassword: false,
          passwordEnteredAt: null,
          lastSignInAt: options.signedInAt,
        },
      };
    },
    newRequestId: () => 'request-0001',
    warn: (message) => warned.push(message),
  };
  const cookies = new Map<string, string>([[cookieNames.session, made.value.session.accessToken]]);
  const jar: CookieJar = {
    get: (name) => cookies.get(name),
    set: (name, value, cookie) => {
      if (cookie.maxAge <= 0) cookies.delete(name);
      else cookies.set(name, value);
    },
    delete: (name) => {
      cookies.delete(name);
    },
  };
  const visit: Visit = { jar, networkAddress: here, userAgent: 'Firefox' };
  return { deps, visit, cookies, removed, erased, warned, erasures: () => erasures };
}

describe('deleteOwnAccount when the erasure meets a deadlock (T-720)', () => {
  it('one deadlock: the erasure runs once more and the account is deleted', async () => {
    const { deps, visit, cookies, erased, removed, erasures } = await setup({
      signedInAt: minutesAgo(5),
      deadlocks: 1,
    });
    const answer = await deleteOwnAccount('confirm', '', visit, deps, back);
    expect(answer).toEqual({ kind: 'deleted' });
    expect(erasures()).toBe(2);
    expect(erased).toHaveLength(1);
    expect(removed).toHaveLength(1);
    expect(cookies.has(cookieNames.session)).toBe(false);
  });

  it('two deadlocks: changed-at-once, nothing erased, still signed in', async () => {
    const { deps, visit, cookies, erased, removed, erasures } = await setup({
      signedInAt: minutesAgo(5),
      deadlocks: 2,
    });
    const answer = await deleteOwnAccount('confirm', '', visit, deps, back);
    expect(answer).toEqual({ kind: 'changed-at-once' });
    expect(erasures()).toBe(2);
    expect(erased).toEqual([]);
    expect(removed).toEqual([]);
    expect(cookies.has(cookieNames.session)).toBe(true);
  });

  it('any other fault is thrown as it is, and run once', async () => {
    const { deps, visit, erasures } = await setup({ signedInAt: minutesAgo(5) });
    const failing: DeleteOwnAccountDeps = {
      ...deps,
      ownAccount: {
        ...deps.ownAccount,
        erase: async () => {
          throw new Error('the database went away');
        },
      },
    };
    await expect(deleteOwnAccount('confirm', '', visit, failing, back)).rejects.toThrow(
      'the database went away',
    );
    expect(erasures()).toBe(0);
  });
});

describe('deleteOwnAccount with no password (T-70, O-11)', () => {
  it('signed in within the hour: erased with no password typed, the user removed, signed out', async () => {
    const env = await setup({ signedInAt: minutesAgo(10) });
    const answer = await deleteOwnAccount('confirm', '', env.visit, env.deps, back);
    expect(answer).toEqual({ kind: 'deleted' });
    expect(env.erased).toHaveLength(1);
    expect(env.removed).toHaveLength(1);
    expect(env.warned).toEqual([]);
    expect(env.cookies.has(cookieNames.session)).toBe(false);
  });

  it('signed in over an hour ago: the password-again screen first, and nothing erased', async () => {
    const env = await setup({ signedInAt: minutesAgo(61) });
    const answer = await deleteOwnAccount('confirm', '', env.visit, env.deps, back);
    expect(answer).toEqual({
      kind: 'password-again',
      to: screenUrl('confirmPassword', { next: back }),
    });
    expect(env.erased).toEqual([]);
    expect(env.removed).toEqual([]);
    expect(env.cookies.has(cookieNames.session)).toBe(true);
  });
});

describe('deleteOwnAccount when the sign-in user is not removed (T-692)', () => {
  it('the erasure stands, this device is signed out, and one line says so', async () => {
    const env = await setup({ signedInAt: minutesAgo(10), removeFails: true });
    const answer = await deleteOwnAccount('confirm', '', env.visit, env.deps, back);
    expect(answer).toEqual({ kind: 'deleted' });
    expect(env.erased).toHaveLength(1);
    expect(env.removed).toHaveLength(1);
    expect(env.warned).toEqual(['erased_account_sign_in_user_not_removed']);
    expect(env.cookies.has(cookieNames.session)).toBe(false);
  });
});

describe('deleteOwnAccount when the removal at once fails or throws (T-695)', () => {
  it.each([
    ['the service rejects', { removeFails: 'rejects' as const }],
    ['signing in is shut', { removeFails: 'shut' as const }],
  ])('%s: the erasure stands, the cookie is cleared, the deleted page', async (_, fails) => {
    const env = await setup({ signedInAt: minutesAgo(10), ...fails });
    const answer = await deleteOwnAccount('confirm', '', env.visit, env.deps, back);
    expect(answer).toEqual({ kind: 'deleted' });
    expect(env.erased).toHaveLength(1);
    expect(env.removed).toHaveLength(1);
    expect(env.warned).toEqual(['erased_account_sign_in_user_not_removed']);
    expect(env.cookies.has(cookieNames.session)).toBe(false);
    expect(env.cookies.has(cookieNames.renew)).toBe(false);
  });

  it('a sign-out that throws after the erasure still clears this device', async () => {
    const env = await setup({ signedInAt: minutesAgo(10), signOutThrows: true });
    const answer = await deleteOwnAccount('confirm', '', env.visit, env.deps, back);
    expect(answer).toEqual({ kind: 'deleted' });
    expect(env.warned).toEqual(['erased_account_sign_out_failed']);
    expect(env.cookies.has(cookieNames.session)).toBe(false);
  });
});
