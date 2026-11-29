// The gate in front of a sign-in service that could not answer at start (step 2.212,
// T-576), on a controlled clock: shut, every call refused; asked again every 30 seconds;
// open only once the service answers "on".
import type { EmailConfirmation, SignInService } from '@srleagues/providers';
import { describe, expect, it } from 'vitest';
import {
  askAgainMilliseconds,
  shutSignInUntilOn,
  SignInNotAvailable,
  type Schedule,
} from './sign-in-gate.ts';

/** A clock of the test's own: what is due runs when the test moves it on. */
function clock() {
  let at = 0;
  const due: { at: number; run: () => void }[] = [];
  const schedule: Schedule = (run, milliseconds) => {
    due.push({ at: at + milliseconds, run });
  };
  const advance = async (milliseconds: number) => {
    at += milliseconds;
    for (;;) {
      const next = due.findIndex((d) => d.at <= at);
      if (next < 0) break;
      const [ready] = due.splice(next, 1);
      ready?.run();
      // Let the question asked by the run answer.
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    }
  };
  return { schedule, advance, pending: () => due.length };
}

/** A service whose every call answers ok, and whose question answers what `answers` says now. */
function service(answers: { now: EmailConfirmation | Error }) {
  const calls: string[] = [];
  const answerAll = new Proxy({} as Record<string, unknown>, {
    get: (_target, name: string) => {
      if (name === 'emailConfirmation') {
        return async () => {
          if (answers.now instanceof Error) throw answers.now;
          return answers.now;
        };
      }
      return async () => {
        calls.push(name);
        return { ok: true, value: { accountId: 'made-up-account' } };
      };
    },
  });
  return { service: answerAll as unknown as SignInService, calls };
}

const everyCall = [
  'startSignUp',
  'startReset',
  'verifyCode',
  'setPassword',
  'signIn',
  'startExternalSignIn',
  'completeExternalSignIn',
  'identify',
  'renew',
  'confirmPassword',
  'changePassword',
  'startEmailChange',
  'confirmEmailChange',
  'signOut',
  'signOutEverywhere',
  'listSessions',
] as const satisfies readonly Exclude<keyof SignInService, 'emailConfirmation'>[];

describe('shutSignInUntilOn (step 2.212)', () => {
  it('refuses every call while shut, and the service is never reached', async () => {
    const c = clock();
    const answers: { now: EmailConfirmation | Error } = { now: { unknown: 'no-connection' } };
    const { service: s, calls } = service(answers);
    const gate = shutSignInUntilOn(s, { schedule: c.schedule });
    expect(gate.open()).toBe(false);
    for (const name of everyCall) {
      const call = gate.signIn[name] as (input: unknown) => Promise<unknown>;
      await expect(call({}), name).rejects.toBeInstanceOf(SignInNotAvailable);
    }
    expect(calls).toEqual([]);
  });

  it('asks again every 30 seconds and opens, with no restart, once the answer is "on"', async () => {
    const c = clock();
    const answers: { now: EmailConfirmation | Error } = { now: { unknown: 'no-answer-in-time' } };
    const { service: s, calls } = service(answers);
    const kinds: string[] = [];
    let opened = 0;
    const gate = shutSignInUntilOn(s, {
      schedule: c.schedule,
      stillShut: (kind) => kinds.push(kind),
      opened: () => (opened += 1),
    });
    await c.advance(askAgainMilliseconds - 1);
    expect(kinds).toEqual([]);
    await c.advance(1);
    expect(kinds).toEqual(['no-answer-in-time']);
    // Still down at the next ask; then it answers "on" before the one after.
    answers.now = new Error('made-up failure');
    await c.advance(askAgainMilliseconds);
    expect(kinds).toEqual(['no-answer-in-time', 'question-failed']);
    expect(gate.open()).toBe(false);
    answers.now = 'on';
    await c.advance(askAgainMilliseconds);
    expect(gate.open()).toBe(true);
    expect(opened).toBe(1);
    // Asked no more once open.
    expect(c.pending()).toBe(0);
    expect(await gate.signIn.identify({ accessToken: 'made-up' })).toMatchObject({ ok: true });
    expect(calls).toEqual(['identify']);
  });

  it('stays shut on "off", a refused key or an answer without the setting, and keeps asking', async () => {
    const c = clock();
    const answers: { now: EmailConfirmation | Error } = { now: 'off' };
    const { service: s } = service(answers);
    const kinds: string[] = [];
    const gate = shutSignInUntilOn(s, {
      schedule: c.schedule,
      stillShut: (kind) => kinds.push(kind),
    });
    await c.advance(askAgainMilliseconds);
    answers.now = { unknown: 'key-refused', status: 401 };
    await c.advance(askAgainMilliseconds);
    answers.now = { unknown: 'setting-missing' };
    await c.advance(askAgainMilliseconds);
    expect(kinds).toEqual(['off', 'key-refused', 'setting-missing']);
    expect(gate.open()).toBe(false);
    await expect(
      gate.signIn.signIn({
        email: 'someone@example.test',
        password: 'made-up',
        device: { deviceId: 'd', label: 'l', networkAddress: '127.0.0.1' },
      }),
    ).rejects.toBeInstanceOf(SignInNotAvailable);
    expect(c.pending()).toBe(1);
  });

  it('an error from a report is caught, said once, and the re-asking goes on (L2)', async () => {
    const c = clock();
    const answers: { now: EmailConfirmation | Error } = { now: { unknown: 'no-connection' } };
    const { service: s } = service(answers);
    let failedReports = 0;
    let openedCalls = 0;
    const gate = shutSignInUntilOn(s, {
      schedule: c.schedule,
      stillShut: () => {
        throw new Error('the alarm itself failed');
      },
      opened: () => {
        openedCalls += 1;
        throw new Error('the warn line failed');
      },
      reportFailed: () => {
        failedReports += 1;
      },
    });
    await c.advance(askAgainMilliseconds);
    await c.advance(askAgainMilliseconds);
    // Still asked again after each throw, and said only once.
    expect(c.pending()).toBe(1);
    expect(failedReports).toBe(1);
    answers.now = 'on';
    await c.advance(askAgainMilliseconds);
    // A throwing "opened" still opens it, and asks no more.
    expect(openedCalls).toBe(1);
    expect(gate.open()).toBe(true);
    expect(c.pending()).toBe(0);
    expect(failedReports).toBe(1);
  });
});
