import { describe, expect, it } from 'vitest';
import { previewMyAccountDeletion } from '../queries/preview-my-account-deletion.ts';
import type {
  OwnAccountDeps,
  OwnAccountStore,
  OwnedLeague,
  PasswordAgainAnswer,
} from '../own-account.ts';
import { deleteMyAccount } from './delete-my-account.ts';

type League = OwnedLeague & { owner: string; state: 'running' | 'restorable' | 'past' };

/** The database's rules in memory: erase_account and my_owned_leagues, by account. */
function world() {
  const leagues = new Map<string, League>();
  const erased = new Set<string>();
  const calls: string[] = [];
  const named = (account: string, state: League['state']) =>
    [...leagues.values()]
      .filter((l) => l.owner === account && l.state === state)
      .map(({ leagueId, slug, name }) => ({ leagueId, slug, name }));
  const store: OwnAccountStore = {
    ownedLeagues: async (account) => {
      calls.push(`owned ${account}`);
      return { running: named(account, 'running'), restorable: named(account, 'restorable') };
    },
    erase: async (account) => {
      calls.push(`erase ${account}`);
      const running = named(account, 'running');
      if (running.length > 0) return { kind: 'owns-a-league', leagues: running };
      const endedRestore = named(account, 'restorable');
      for (const l of leagues.values())
        if (l.owner === account && l.state === 'restorable') l.state = 'past';
      erased.add(account);
      return { kind: 'erased', endedRestore };
    },
  };
  const add = (leagueId: string, owner: string, state: League['state']) =>
    leagues.set(leagueId, { leagueId, slug: leagueId, name: `League ${leagueId}`, owner, state });
  /** The hand-over's side (O-7): refused for an erased account, as 0041's trigger refuses it. */
  const handOver = (leagueId: string, to: string) => {
    calls.push(`hand-over ${leagueId} to ${to}`);
    const league = leagues.get(leagueId);
    if (league === undefined || erased.has(to)) return 'refused';
    league.owner = to;
    return 'handed';
  };
  return { leagues, erased, calls, store, add, handOver };
}

const context = (accountId: string) => ({ accountId, requestId: 'r1' });

function depsFor(
  w: ReturnType<typeof world>,
  password: (typed: string) => Promise<PasswordAgainAnswer> = async (typed) =>
    typed === 'right one' ? { kind: 'confirmed' } : { kind: 'wrong-password' },
): OwnAccountDeps & { removed: number } {
  const deps = {
    removed: 0,
    ownAccount: w.store,
    passwordAgain: async (typed: string) => {
      w.calls.push('password');
      return password(typed);
    },
    removeSignInUser: async () => {
      deps.removed += 1;
      return true;
    },
  };
  return deps;
}

describe('deleteMyAccount (O-11, step 2.133 part 2)', () => {
  it('erases an account that owns no league, then ends its sign-in user', async () => {
    const w = world();
    const deps = depsFor(w);
    expect(await deleteMyAccount(context('ana'), { password: 'right one' }, deps)).toEqual({
      ok: true,
      value: { endedRestore: [], signInUserRemoved: true },
    });
    expect(w.erased.has('ana')).toBe(true);
    expect(deps.removed).toBe(1);
  });

  it('refuses while it owns a league not deleted, naming each, and checks no password', async () => {
    const w = world();
    w.add('one', 'ana', 'running');
    w.add('two', 'ana', 'running');
    w.add('gone', 'ana', 'restorable');
    const deps = depsFor(w);
    const refused = await deleteMyAccount(context('ana'), { password: 'right one' }, deps);
    expect(refused).toEqual({
      ok: false,
      error: {
        code: 'owns-a-league',
        leagues: [
          { leagueId: 'one', slug: 'one', name: 'League one' },
          { leagueId: 'two', slug: 'two', name: 'League two' },
        ],
      },
    });
    expect(w.calls).toEqual(['owned ana']);
    expect(w.erased.size).toBe(0);
    expect(w.leagues.get('gone')?.state).toBe('restorable');
    expect(deps.removed).toBe(0);
  });

  it('a wrong password, or one asked too often, erases nothing', async () => {
    const w = world();
    const deps = depsFor(w);
    expect(await deleteMyAccount(context('ana'), { password: 'wrong' }, deps)).toEqual({
      ok: false,
      error: { code: 'wrong-password' },
    });
    const limited = depsFor(w, async () => ({ kind: 'too-many-attempts', retryAfterSeconds: 60 }));
    expect(await deleteMyAccount(context('ana'), { password: 'right one' }, limited)).toEqual({
      ok: false,
      error: { code: 'too-many-attempts', retryAfterSeconds: 60 },
    });
    const ended = depsFor(w, async () => ({ kind: 'sign-in-again' }));
    expect(await deleteMyAccount(context('ana'), { password: 'right one' }, ended)).toMatchObject({
      error: { code: 'sign-in-again' },
    });
    expect(await deleteMyAccount(context('ana'), { password: 7 }, deps)).toMatchObject({
      error: { code: 'invalid-input' },
    });
    expect(w.calls.filter((call) => call.startsWith('erase'))).toEqual([]);
    expect(w.erased.size + deps.removed + limited.removed + ended.removed).toBe(0);
  });

  it('a league it already deleted does not stop it, and its 30 days end (S-150)', async () => {
    const w = world();
    w.add('gone', 'ana', 'restorable');
    w.add('long-gone', 'ana', 'past');
    const deps = depsFor(w);
    expect(await previewMyAccountDeletion(context('ana'), deps)).toEqual({
      ok: true,
      value: { running: [], restorable: [{ leagueId: 'gone', slug: 'gone', name: 'League gone' }] },
    });
    expect(await deleteMyAccount(context('ana'), { password: 'right one' }, deps)).toEqual({
      ok: true,
      value: {
        endedRestore: [{ leagueId: 'gone', slug: 'gone', name: 'League gone' }],
        signInUserRemoved: true,
      },
    });
    expect(w.leagues.get('gone')?.state).toBe('past');
  });

  it("touches only the session's account: another account and its leagues stay", async () => {
    const w = world();
    w.add('bens', 'ben', 'running');
    w.add('bens-gone', 'ben', 'restorable');
    const deps = depsFor(w);
    expect(await deleteMyAccount(context('ana'), { password: 'right one' }, deps)).toMatchObject({
      ok: true,
      value: { endedRestore: [] },
    });
    expect([...w.erased]).toEqual(['ana']);
    expect(w.leagues.get('bens')).toMatchObject({ owner: 'ben', state: 'running' });
    expect(w.leagues.get('bens-gone')).toMatchObject({ owner: 'ben', state: 'restorable' });
    expect(w.calls).toEqual(['owned ana', 'password', 'erase ana']);
  });

  it('an admin of a league they do not own may delete their account; its owner may not', async () => {
    // Being an admin, a scorekeeper or a coach gives no league to run: only owning does
    // (O-7). The database ends the admin's grants with the erasure (erase_account).
    const w = world();
    w.add('league', 'owner', 'running');
    const deps = depsFor(w);
    expect(await deleteMyAccount(context('admin'), { password: 'right one' }, deps)).toMatchObject({
      ok: true,
    });
    expect(await deleteMyAccount(context('owner'), { password: 'right one' }, deps)).toMatchObject({
      error: { code: 'owns-a-league' },
    });
  });

  it('a sign-in service that cannot be reached leaves the erasure standing, and says so', async () => {
    const w = world();
    const deps = { ...depsFor(w), removeSignInUser: async () => false };
    expect(await deleteMyAccount(context('ana'), { password: 'right one' }, deps)).toEqual({
      ok: true,
      value: { endedRestore: [], signInUserRemoved: false },
    });
    expect(w.erased.has('ana')).toBe(true);
  });
});

describe('deleteMyAccount when the removal at once throws (T-695)', () => {
  it('a sign-in service that rejects leaves the erasure standing, and answers deleted', async () => {
    const w = world();
    const deps = {
      ...depsFor(w),
      removeSignInUser: () => Promise.reject(new Error('the service timed out')),
    };
    expect(await deleteMyAccount(context('ana'), { password: 'right one' }, deps)).toEqual({
      ok: true,
      value: { endedRestore: [], signInUserRemoved: false },
    });
    expect(w.erased.has('ana')).toBe(true);
  });
});

describe('deleteMyAccount while a league is being handed to the account (T-693)', () => {
  it('a hand-over that lands while the password is checked: the erasure refuses, naming it', async () => {
    const w = world();
    w.add('handed', 'giver', 'running');
    let handed = false;
    const deps = depsFor(w, async () => {
      // The other side, in the middle of this command: after its first read, before the erasure.
      handed = w.handOver('handed', 'ana') === 'handed';
      return { kind: 'confirmed' };
    });
    const refused = await deleteMyAccount(context('ana'), { password: 'right one' }, deps);
    const met =
      handed &&
      w.calls.join(' | ') === 'owned ana | password | hand-over handed to ana | erase ana';
    expect(met, 'did not race: the hand-over did not land between the read and the erasure').toBe(
      true,
    );
    expect(refused).toEqual({
      ok: false,
      error: {
        code: 'owns-a-league',
        leagues: [{ leagueId: 'handed', slug: 'handed', name: 'League handed' }],
      },
    });
    expect(w.erased.size).toBe(0);
    expect(deps.removed).toBe(0);
  });

  it('an erasure that lands first: the hand-over that follows is refused', async () => {
    const w = world();
    w.add('kept', 'giver', 'running');
    let answer: string | undefined;
    const deps = {
      ...depsFor(w),
      removeSignInUser: async () => {
        // The other side, in the middle of this command: after the erasure committed.
        answer = w.handOver('kept', 'ana');
        return true;
      },
    };
    expect(await deleteMyAccount(context('ana'), { password: 'right one' }, deps)).toMatchObject({
      ok: true,
    });
    const met =
      answer !== undefined &&
      w.calls.join(' | ') === 'owned ana | password | erase ana | hand-over kept to ana';
    expect(met, 'did not race: the hand-over did not come right after the erasure').toBe(true);
    expect(answer).toBe('refused');
    expect(w.leagues.get('kept')?.owner).toBe('giver');
  });
});
