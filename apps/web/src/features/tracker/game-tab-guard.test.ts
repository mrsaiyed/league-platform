import { describe, expect, it } from 'vitest';
import { gameTab, type GameTabEvents, type TabLocks, type ThisTab } from './game-tab-guard.ts';

const game = '00000000-0000-4000-8000-0000000000a1';
const other = '00000000-0000-4000-8000-0000000000a2';

/**
 * A browser's lock manager, as the Web Locks API describes it: one holder a name, queued
 * requests granted in order, and `steal` releasing the holder, whose request then rejects
 * with AbortError.
 */
function fakeLocks(): TabLocks {
  type Holder = { name: string; reject: (error: unknown) => void };
  const held = new Map<string, Holder>();
  const queued = new Map<string, (() => void)[]>();
  const next = (name: string) => queued.get(name)?.shift()?.();
  const grant = (name: string, callback: (lock: unknown) => Promise<void> | undefined) =>
    new Promise<unknown>((resolve, reject) => {
      const holder = { name, reject };
      held.set(name, holder);
      void Promise.resolve(callback({ name })).then((value) => {
        if (held.get(name) !== holder) return;
        held.delete(name);
        resolve(value);
        next(name);
      });
    });
  return {
    request(name, options, callback) {
      if (options.steal === true) {
        const holder = held.get(name);
        held.delete(name);
        holder?.reject(new DOMException('stolen', 'AbortError'));
        return grant(name, callback);
      }
      if (!held.has(name)) return grant(name, callback);
      if (options.ifAvailable === true) return Promise.resolve(callback(null));
      return new Promise((resolve, reject) => {
        const go = () => void grant(name, callback).then(resolve, reject);
        queued.set(name, [...(queued.get(name) ?? []), go]);
        options.signal?.addEventListener('abort', () => {
          queued.set(
            name,
            (queued.get(name) ?? []).filter((waiting) => waiting !== go),
          );
          reject(new DOMException('aborted', 'AbortError'));
        });
      });
    },
  };
}

const settled = async <T>(promise: Promise<T>): Promise<T | 'pending'> =>
  Promise.race([
    promise,
    new Promise<'pending'>((resolve) => setTimeout(() => resolve('pending'), 20)),
  ]);

function tab(
  locks: TabLocks | undefined,
  said: string[],
  who: string,
  id = game,
  thisTab: ThisTab = new Map(),
) {
  const events: GameTabEvents = {
    waiting: () => said.push(`${who} waits`),
    lost: () => said.push(`${who} lost`),
  };
  return gameTab(id, locks, events, thisTab);
}

describe('one tab scores a game (step 2.343, T-1072, S-394)', () => {
  it('a second tab of the same game waits, says so, and holds it once the first lets go', async () => {
    const locks = fakeLocks();
    const said: string[] = [];
    const first = tab(locks, said, 'first');
    expect(await first.take()).toBe(true);
    const second = tab(locks, said, 'second');
    const taken = second.take();
    expect(await settled(taken)).toBe('pending');
    expect(said).toEqual(['second waits']);
    first.release();
    expect(await settled(taken)).toBe(true);
    // And the first, taking it again, now waits behind the second.
    expect(await settled(first.take())).toBe('pending');
    expect(said).toEqual(['second waits', 'first waits']);
  });

  it('"Score here instead" takes the game at once, and the first tab is told it lost it', async () => {
    const locks = fakeLocks();
    const said: string[] = [];
    const first = tab(locks, said, 'first');
    await first.take();
    const second = tab(locks, said, 'second');
    const taken = second.take();
    expect(await settled(taken)).toBe('pending');
    second.steal();
    expect(await settled(taken)).toBe(true);
    expect(said).toEqual(['second waits', 'first lost']);
    // The second holds it: a third tab waits behind it.
    expect(await settled(tab(locks, said, 'third').take())).toBe('pending');
  });

  it('the same tab opening the game again is never told of itself', async () => {
    const locks = fakeLocks();
    const said: string[] = [];
    const same: ThisTab = new Map();
    const before = tab(locks, said, 'before', game, same);
    await before.take();
    before.release();
    expect(await settled(tab(locks, said, 'again', game, same).take())).toBe(true);
    expect(said).toEqual([]);
  });

  it('another game is not held back', async () => {
    const locks = fakeLocks();
    const said: string[] = [];
    expect(await tab(locks, said, 'first').take()).toBe(true);
    expect(await settled(tab(locks, said, 'other', other).take())).toBe(true);
  });

  it('a tab that stops waiting never holds the game, and does not keep it from a third', async () => {
    const locks = fakeLocks();
    const said: string[] = [];
    const first = tab(locks, said, 'first');
    await first.take();
    const second = tab(locks, said, 'second');
    const taken = second.take();
    second.release();
    expect(await settled(taken)).toBe(false);
    first.release();
    expect(await settled(tab(locks, said, 'third').take())).toBe(true);
  });

  it('no lock manager scores unguarded; one that refuses waits, and "Score here instead" still opens', async () => {
    expect(await tab(undefined, [], 'old').take()).toBe(true);
    const said: string[] = [];
    const refusing: TabLocks = { request: () => Promise.reject(new Error('SecurityError')) };
    const refused = tab(refusing, said, 'refused');
    const taken = refused.take();
    expect(await settled(taken)).toBe('pending');
    expect(said).toEqual(['refused waits']);
    refused.steal();
    expect(await settled(taken)).toBe(true);
  });
});
