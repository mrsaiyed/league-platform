// One tab of a browser scores a game at a time (step 2.343, T-1072). Two tabs of the
// same scorer share the device's one queue, so a second tab that opens a game already
// open in another waits, records nothing, and opens the game by itself once the first
// tab lets it go (closed, or left). A Web Lock per game does this in the browser alone:
// the browser frees it when the tab closes, and nothing is asked of the server.

/** The part of the browser's lock manager the guard uses (navigator.locks). */
export type TabLocks = {
  request(
    name: string,
    options: { readonly ifAvailable?: boolean; readonly signal?: AbortSignal },
    callback: (lock: unknown) => Promise<void> | undefined,
  ): Promise<unknown>;
};

export type GameTabHold = {
  /** True once this tab holds the game; false only when let go of before that. */
  readonly ready: Promise<boolean>;
  /** Lets the game go, or stops waiting for it. */
  release(): void;
};

export const gameTabLockName = (gameId: string): string => `srleagues-tracker-game:${gameId}`;

/**
 * Takes the game for this tab. `waiting` is called once if another tab holds it. A
 * browser with no lock manager, or one that refuses locks, scores as before, unguarded.
 */
export function holdGameTab(
  gameId: string,
  locks: TabLocks | undefined,
  waiting: () => void,
): GameTabHold {
  let free = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    free = resolve;
  });
  const stop = new AbortController();
  const release = () => {
    stop.abort();
    free();
  };
  if (locks === undefined) return { ready: Promise.resolve(true), release };
  const name = gameTabLockName(gameId);
  const ready = new Promise<boolean>((resolve) => {
    const failed = () => resolve(!stop.signal.aborted);
    const take = () => {
      resolve(!stop.signal.aborted);
      return held;
    };
    locks
      .request(name, { ifAvailable: true }, (lock) => {
        if (lock !== null) return take();
        waiting();
        locks.request(name, { signal: stop.signal }, take).catch(failed);
        return undefined;
      })
      .catch(failed);
  });
  return { ready, release };
}
