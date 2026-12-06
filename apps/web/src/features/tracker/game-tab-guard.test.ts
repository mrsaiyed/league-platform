import { describe, expect, it } from 'vitest';
import { holdGameTab, type TabLocks } from './game-tab-guard.ts';

const game = '00000000-0000-4000-8000-0000000000a1';
const other = '00000000-0000-4000-8000-0000000000a2';

/** A browser's lock manager, as the Web Locks API describes it: one holder a name. */
function fakeLocks(): TabLocks {
  const held = new Set<string>();
  const queued = new Map<string, (() => void)[]>();
  const grant = (name: string, callback: (lock: unknown) => Promise<void> | undefined) => {
    held.add(name);
    return Promise.resolve(callback({ name })).finally(() => {
      held.delete(name);
      queued.get(name)?.shift()?.();
    });
  };
  return {
    request(name, options, callback) {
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

describe('one tab scores a game (step 2.343, T-1072)', () => {
  it('a second tab of the same game waits, says so, and holds it once the first lets go', async () => {
    const locks = fakeLocks();
    const said: string[] = [];
    const first = holdGameTab(game, locks, () => said.push('first'));
    expect(await first.ready).toBe(true);
    const second = holdGameTab(game, locks, () => said.push('second'));
    expect(await settled(second.ready)).toBe('pending');
    expect(said).toEqual(['second']);
    first.release();
    expect(await settled(second.ready)).toBe(true);
    // And the first tab, opened again, now waits behind the second.
    const again = holdGameTab(game, locks, () => said.push('again'));
    expect(await settled(again.ready)).toBe('pending');
    expect(said).toEqual(['second', 'again']);
  });

  it('another game is not held back', async () => {
    const locks = fakeLocks();
    expect(await holdGameTab(game, locks, () => undefined).ready).toBe(true);
    expect(await settled(holdGameTab(other, locks, () => undefined).ready)).toBe(true);
  });

  it('a tab that stops waiting never holds the game, and does not keep it from a third', async () => {
    const locks = fakeLocks();
    const first = holdGameTab(game, locks, () => undefined);
    await first.ready;
    const second = holdGameTab(game, locks, () => undefined);
    second.release();
    expect(await settled(second.ready)).toBe(false);
    first.release();
    expect(await settled(holdGameTab(game, locks, () => undefined).ready)).toBe(true);
  });

  it('a browser with no lock manager, or one that refuses, scores unguarded', async () => {
    expect(await holdGameTab(game, undefined, () => undefined).ready).toBe(true);
    const refusing: TabLocks = { request: () => Promise.reject(new Error('SecurityError')) };
    expect(await holdGameTab(game, refusing, () => undefined).ready).toBe(true);
  });
});
