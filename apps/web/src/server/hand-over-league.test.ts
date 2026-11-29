// The password again in front of handing a league over and leaving it (step 2.133 part 3,
// T-70, T-711): no command runs, nor is even asked of the database, until the password
// typed on the form is confirmed (or, for an account with no password, the session proved
// itself within the hour). Who may do each is the command's, tested with the database in
// packages/database (stores/ownership-commands.test.ts, the races in tests/real-postgres).
import type { CommandDeps, OwnershipTx } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import type { LeagueRequestContext } from './context.ts';
import {
  acceptOwnershipTyped,
  declineOwnershipAsked,
  leaveLeagueTyped,
  offerOwnershipTyped,
  withdrawOwnershipOfferAsked,
} from './hand-over-league.ts';
import type { TypedPasswordCheck } from './sign-in/flows.ts';

const now = new Date('2026-06-30T12:00:00.000Z');
const back = '/made-up-hoops/admin/settings';
const admin = '01900000-0000-7000-8000-0000000000a2';

function requestOf(minutesSince: number | null, hasPassword = true): LeagueRequestContext {
  const at = minutesSince === null ? now : new Date(now.getTime() - minutesSince * 60_000);
  return {
    kind: 'league',
    requestId: 'r-1',
    account:
      minutesSince === null
        ? null
        : {
            accountId: '01900000-0000-7000-8000-0000000000a1',
            sessionId: 's-1',
            hasPassword,
            passwordEnteredAt: hasPassword ? at : null,
            lastSignInAt: at,
          },
    league: { id: '01900000-0000-7000-8000-000000000001', slug: 'made-up-hoops', status: 'live' },
  };
}

function deps(calls: string[]): CommandDeps<OwnershipTx> {
  return {
    transaction: async () => {
      calls.push('transaction');
      throw new Error('made-up: the command was run');
    },
    events: [],
    log: () => {},
    now: () => now.getTime(),
  };
}

const checks = (calls: string[], answer: TypedPasswordCheck) => async (password: string) => {
  calls.push(`password ${password}`);
  return answer;
};

type Typed = (
  context: LeagueRequestContext,
  calls: string[],
  check: TypedPasswordCheck,
) => Promise<unknown>;
const actions: [string, Typed][] = [
  [
    'offer',
    (context, calls, check) =>
      offerOwnershipTyped(
        context,
        { toAccountId: admin, ownerStaysAdmin: true, password: 'made-up pass' },
        deps(calls),
        checks(calls, check),
        now,
        back,
      ),
  ],
  [
    'accept',
    (context, calls, check) =>
      acceptOwnershipTyped(
        context,
        { password: 'made-up pass' },
        deps(calls),
        checks(calls, check),
        now,
        back,
      ),
  ],
  [
    'leave',
    (context, calls, check) =>
      leaveLeagueTyped(
        context,
        { password: 'made-up pass' },
        deps(calls),
        checks(calls, check),
        now,
        back,
      ),
  ],
];

describe.each(actions)('the password again in front of %s', (_name, typed) => {
  it('refuses someone signed out before any password or command', async () => {
    const calls: string[] = [];
    expect(await typed(requestOf(null), calls, { kind: 'confirmed' })).toEqual({
      kind: 'refused',
      code: 'not-allowed',
    });
    expect(calls).toEqual([]);
  });

  it('runs no command on a wrong password, even within the hour', async () => {
    const calls: string[] = [];
    expect(await typed(requestOf(1), calls, { kind: 'wrong-password' })).toEqual({
      kind: 'wrong-password',
    });
    expect(calls).toEqual(['password made-up pass']);
  });

  it('passes on too many attempts and an ended session, running nothing', async () => {
    for (const check of [
      { kind: 'too-many-attempts', retryAfterSeconds: 60 },
      { kind: 'sign-in-again' },
    ] as const) {
      const calls: string[] = [];
      expect(await typed(requestOf(1), calls, check)).toEqual(check);
      expect(calls).toEqual(['password made-up pass']);
    }
  });

  it('runs the command once the password is confirmed, even after the hour', async () => {
    const calls: string[] = [];
    await expect(typed(requestOf(120), calls, { kind: 'confirmed' })).rejects.toThrow(
      'made-up: the command was run',
    );
    expect(calls).toEqual(['password made-up pass', 'transaction']);
  });

  it('with no password: the hour rule, sending to the password-again screen first', async () => {
    const calls: string[] = [];
    const answer = await typed(requestOf(61, false), calls, { kind: 'confirmed' });
    expect(answer).toMatchObject({ kind: 'password-again' });
    if (typeof answer !== 'object' || answer === null || !('to' in answer)) return;
    expect(new URL(String(answer.to), 'http://x').searchParams.get('next')).toBe(back);
    expect(calls).toEqual([]);
    const within: string[] = [];
    await expect(typed(requestOf(59, false), within, { kind: 'confirmed' })).rejects.toThrow(
      'made-up: the command was run',
    );
    expect(within).toEqual(['transaction']);
  });
});

describe('withdrawing and declining ask for no password (they only undo)', () => {
  it('runs each command straight away', async () => {
    for (const run of [withdrawOwnershipOfferAsked, declineOwnershipAsked]) {
      const calls: string[] = [];
      await expect(run(requestOf(120), deps(calls))).rejects.toThrow(
        'made-up: the command was run',
      );
      expect(calls).toEqual(['transaction']);
    }
  });
});
