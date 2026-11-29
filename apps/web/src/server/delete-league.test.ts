// The password-again rule in front of leagues.delete (step 2.133 part 1, T-70): nothing is
// deleted, nor even asked of the command, until the session proved itself in the last
// hour. Who may delete (the owner only) is the command's, tested with the database in
// packages/database (stores/delete-league-commands.test.ts).
import type { CommandDeps, LeaguesTx } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import type { LeagueRequestContext } from './context.ts';
import { deleteLeagueAsked, deleteLeagueTyped } from './delete-league.ts';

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

// The owner's own form (T-625): the read before anything, then the name, then the password,
// then the command. The first transaction is the read (the owner and the league's name);
// any second one is the command, which this fake refuses to run.
const owner = '01900000-0000-7000-8000-0000000000a1';
function formDeps(calls: string[], ownerId: string): CommandDeps<LeaguesTx> {
  const tx = {
    leagues: {
      currentLeague: async () => ({
        id: '01900000-0000-7000-8000-000000000001',
        name: 'Made-up Hoops',
        version: 3,
      }),
      hasGameLiveNow: async () => false,
    },
    access: { ownerAccountId: async () => ownerId, activeGrantsOf: async () => [] },
  } as unknown as LeaguesTx;
  return {
    transaction: async (_context, work) => {
      calls.push('transaction');
      if (calls.filter((call) => call === 'transaction').length > 1) {
        throw new Error('made-up: the command was run');
      }
      return work(tx);
    },
    events: [],
    log: () => {},
    now: () => now.getTime(),
  };
}
const typed = (name: string, password = 'a made-up password') => ({ version: 3, name, password });
const check = (calls: string[], kind: 'confirmed' | 'wrong-password') => async () => {
  calls.push('password');
  return { kind } as const;
};

describe('deleteLeagueTyped', () => {
  it('refuses someone who is not the owner before the name or password is looked at', async () => {
    const calls: string[] = [];
    const answer = await deleteLeagueTyped(
      requestOf(5),
      typed('Made-up Hoops'),
      formDeps(calls, '01900000-0000-7000-8000-0000000000b2'),
      check(calls, 'confirmed'),
      now,
      back,
    );
    expect(answer).toEqual({ kind: 'refused', code: 'not-allowed' });
    expect(calls).toEqual(['transaction']);
  });

  it('tries no password when the name typed is not the league name, capitals counted', async () => {
    for (const name of ['made-up hoops', 'Made-up Hoop', '']) {
      const calls: string[] = [];
      const answer = await deleteLeagueTyped(
        requestOf(5),
        typed(name),
        formDeps(calls, owner),
        check(calls, 'confirmed'),
        now,
        back,
      );
      expect(answer, name).toEqual({ kind: 'name-differs' });
      expect(calls, name).toEqual(['transaction']);
    }
  });

  it('runs no command on a wrong password, even typed within the hour', async () => {
    const calls: string[] = [];
    const answer = await deleteLeagueTyped(
      requestOf(5),
      typed('  Made-up Hoops '),
      formDeps(calls, owner),
      check(calls, 'wrong-password'),
      now,
      back,
    );
    expect(answer).toEqual({ kind: 'wrong-password' });
    expect(calls).toEqual(['transaction', 'password']);
  });

  it('runs the command once the name and the password are right, even after the hour', async () => {
    const calls: string[] = [];
    await expect(
      deleteLeagueTyped(
        requestOf(90),
        typed('Made-up Hoops'),
        formDeps(calls, owner),
        check(calls, 'confirmed'),
        now,
        back,
      ),
    ).rejects.toThrow('made-up: the command was run');
    expect(calls).toEqual(['transaction', 'password', 'transaction']);
  });
});
