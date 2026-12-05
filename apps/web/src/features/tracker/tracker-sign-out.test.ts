// Signing out with a game open (step 2.127): the session is released first, the person
// is asked when plays are waiting, and the game is kept on the device while they wait.
import { afterEach, describe, expect, it } from 'vitest';
import { forgetAllDrafts, nameBox, readDrafts, typed, writeDrafts } from './players-form.ts';
import {
  beforeSignOut,
  clearOnSignOut,
  holdSignOut,
  trackerSignOutHold,
  waitingOnDevice,
  type TrackerSignOutHold,
} from './tracker-sign-out.ts';

describe('waitingOnDevice (step 2.38)', () => {
  const kept = (...states: ('waiting' | 'not-saved')[]) =>
    Promise.resolve(states.map((state) => ({ state })));

  it("counts the plays the device's queue keeps before the game has loaded them", async () => {
    expect(await waitingOnDevice(0, () => kept('waiting', 'not-saved', 'waiting'))).toBe(2);
  });

  it("keeps the controller's count when it is more, or the queue cannot be read", async () => {
    expect(await waitingOnDevice(3, () => kept('waiting'))).toBe(3);
    expect(await waitingOnDevice(1, () => Promise.reject(new Error('no storage')))).toBe(1);
  });

  it('asks before signing out when the plays are counted only from the queue', async () => {
    const asked: number[] = [];
    const hold: TrackerSignOutHold = {
      waitingPlays: () => waitingOnDevice(0, () => kept('waiting')),
      leave: async () => {},
    };
    expect(await beforeSignOut(hold, (n) => (asked.push(n), true))).toEqual({
      go: true,
      clearKeptGames: false,
    });
    expect(asked).toEqual([1]);
  });
});

function openGame(waiting: number) {
  const done: string[] = [];
  const hold: TrackerSignOutHold = {
    waitingPlays: () => waiting,
    leave: async () => {
      done.push('released');
    },
  };
  return { hold, done };
}

let letGo = () => {};
afterEach(() => letGo());

describe('beforeSignOut', () => {
  it('with no game open, signs out and clears the kept games, asking nothing', async () => {
    const asked: number[] = [];
    expect(await beforeSignOut(null, (n) => (asked.push(n), true))).toEqual({
      go: true,
      clearKeptGames: true,
    });
    expect(asked).toEqual([]);
  });

  it('with a game open and nothing waiting, releases the session first and clears', async () => {
    const { hold, done } = openGame(0);
    const asked: number[] = [];
    expect(await beforeSignOut(hold, (n) => (asked.push(n), true))).toEqual({
      go: true,
      clearKeptGames: true,
    });
    expect([asked, done]).toEqual([[], ['released']]);
  });

  it('with plays waiting, asks with their number; yes releases and keeps the game', async () => {
    const { hold, done } = openGame(3);
    const asked: number[] = [];
    expect(await beforeSignOut(hold, (n) => (asked.push(n), true))).toEqual({
      go: true,
      clearKeptGames: false,
    });
    expect([asked, done]).toEqual([[3], ['released']]);
  });

  it('with plays waiting, no stops the sign-out and leaves the game open', async () => {
    const { hold, done } = openGame(2);
    expect(await beforeSignOut(hold, () => false)).toEqual({ go: false, clearKeptGames: false });
    expect(done).toEqual([]);
  });

  it('signs out even when the release fails (the session then runs out)', async () => {
    const hold: TrackerSignOutHold = {
      waitingPlays: () => 0,
      leave: () => Promise.reject(new Error('no answer')),
    };
    expect((await beforeSignOut(hold, () => true)).go).toBe(true);
  });
});

describe('holdSignOut', () => {
  it('holds the open game until the page lets go of it, and only its own', () => {
    const first = openGame(0).hold;
    const second = openGame(0).hold;
    const releaseFirst = holdSignOut(first);
    letGo = holdSignOut(second);
    releaseFirst();
    expect(trackerSignOutHold()).toBe(second);
    letGo();
    expect(trackerSignOutHold()).toBeNull();
  });
});

/** A device's storage with only what the drafts and the sign-out use. */
const deviceStorage = () => {
  const kept = new Map<string, string>();
  return {
    kept,
    get length() {
      return kept.size;
    },
    key: (i: number) => [...kept.keys()][i] ?? null,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
};

describe('clearOnSignOut (step 2.325)', () => {
  const scorer = { gameId: 'game-1', accountId: 'person-a' };
  const ways = (store: ReturnType<typeof deviceStorage>, cleared: string[]) => ({
    pages: async () => void cleared.push('pages'),
    account: async () => void cleared.push('account'),
    games: async () => void cleared.push('games'),
    drafts: () => forgetAllDrafts(store),
  });

  it('forgets a half-typed player name, so the next scorer on the device never sees it', async () => {
    const store = deviceStorage();
    writeDrafts(store, scorer, typed({}, nameBox('home'), 'Half a na'));
    const cleared: string[] = [];
    await clearOnSignOut({ go: true, clearKeptGames: true }, ways(store, cleared));
    expect(readDrafts(store, scorer)).toEqual({});
    expect(store.kept.size).toBe(0);
    expect(cleared).toEqual(['pages', 'account', 'games']);
  });

  it('forgets the drafts even when the games stay because plays wait to be sent', async () => {
    const store = deviceStorage();
    writeDrafts(store, scorer, typed({}, nameBox('away'), 'Made Up'));
    const cleared: string[] = [];
    await clearOnSignOut({ go: true, clearKeptGames: false }, ways(store, cleared));
    expect(readDrafts(store, scorer)).toEqual({});
    expect(cleared).toEqual(['pages', 'account']);
  });

  it('clears nothing when the sign-out does not go ahead', async () => {
    const store = deviceStorage();
    writeDrafts(store, scorer, typed({}, nameBox('home'), 'Still typing'));
    const cleared: string[] = [];
    await clearOnSignOut({ go: false, clearKeptGames: false }, ways(store, cleared));
    expect(readDrafts(store, scorer)).toEqual({ 'home:name': 'Still typing' });
    expect(cleared).toEqual([]);
  });
});
