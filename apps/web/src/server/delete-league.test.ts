// The password-again rule in front of leagues.delete (step 2.133 part 1, T-70): nothing is
// deleted, nor even asked of the command, until the session proved itself in the last
// hour. Who may delete (the owner only) is the command's, tested with the database in
// packages/database (stores/delete-league-commands.test.ts).
import type { CommandDeps, LeaguesTx } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import type { LeagueRequestContext } from './context.ts';
import { deleteLeagueAsked } from './delete-league.ts';

const now = new Date('2026-06-30T12:00:00.000Z');
const back = '/made-up-hoops/admin/settings';

function requestOf(minutesSincePassword: number | null): LeagueRequestContext {
  return {
    kind: 'league',
    requestId: 'r-1',
    account:
      minutesSincePassword === null
        ? null
        : {
            accountId: '01900000-0000-7000-8000-0000000000a1',
            sessionId: 's-1',
            hasPassword: true,
            passwordEnteredAt: new Date(now.getTime() - minutesSincePassword * 60_000),
            lastSignInAt: now,
          },
    league: { id: '01900000-0000-7000-8000-000000000001', slug: 'made-up-hoops', status: 'live' },
  };
}

function deps(calls: string[]): CommandDeps<LeaguesTx> {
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

describe('deleteLeagueAsked', () => {
  it('sends someone whose password was typed over an hour ago to type it again first', async () => {
    const calls: string[] = [];
    const answer = await deleteLeagueAsked(requestOf(61), 3, deps(calls), now, back);
    expect(answer.kind).toBe('password-again');
    if (answer.kind !== 'password-again') return;
    expect(new URL(answer.to, 'http://x').searchParams.get('next')).toBe(back);
    expect(calls).toEqual([]);
  });

  it('refuses someone signed out without running the command', async () => {
    const calls: string[] = [];
    expect(await deleteLeagueAsked(requestOf(null), 3, deps(calls), now, back)).toEqual({
      kind: 'refused',
      code: 'not-allowed',
    });
    expect(calls).toEqual([]);
  });

  it('runs the command within the hour', async () => {
    const calls: string[] = [];
    await expect(deleteLeagueAsked(requestOf(59), 3, deps(calls), now, back)).rejects.toThrow(
      'made-up: the command was run',
    );
    expect(calls).toEqual(['transaction']);
  });
});
