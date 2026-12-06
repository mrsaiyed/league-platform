// One tab of a browser scores a game at a time (step 2.343, T-1072, S-394). Two tabs or
// windows of the same scorer share the device's one queue, so a second one that opens a
// game already open in another waits, records nothing, and opens the game by itself once
// the first lets it go, or at once when the scorer chooses "Score here instead" (the
// lock taken with `steal`: the first is told and stops). A Web Lock per game does this in
// the browser alone: the browser frees it when the tab closes; nothing asks the server.

/** The part of the browser's lock manager the guard uses (navigator.locks). */
export type TabLocks = {
  request(
    name: string,
    options: {
      readonly ifAvailable?: boolean;
      readonly steal?: boolean;
      readonly signal?: AbortSignal;
    },
    callback: (lock: unknown) => Promise<void> | undefined,
  ): Promise<unknown>;
};

export type GameTabEvents = {
  /** Another tab or window holds the game (or the browser refused the lock): this one waits. */
  readonly waiting: () => void;
  /** Another tab or window took the game with "Score here instead": this one stops. */
  readonly lost: () => void;
};

export type GameTab = {
  /** True once this tab holds the game; false when let go of before that. */
  take(): Promise<boolean>;
  /** "Score here instead": takes the game from whichever tab holds it. */
  steal(): void;
  /** Lets the game go, or stops waiting for it. `take` may be called again later. */
  release(): void;
};

export const gameTabLockName = (gameId: string): string => `srleagues-tracker-game:${gameId}`;

// This tab's last request for each game, settled once its lock is let go: a page opening
// the game again in the same tab waits for it, so it is never told of itself (fix round 1).
// (Each test of this file is given a tab of its own.)
export type ThisTab = Map<string, Promise<unknown>>;
const lastInThisTab: ThisTab = new Map();

/**
 * A browser with no lock manager scores as before, unguarded. One that refuses a lock is
 * not trusted to be free: the tab waits, and "Score here instead" still opens the game.
 */
export function gameTab(
  gameId: string,
  locks: TabLocks | undefined,
  events: GameTabEvents,
  thisTab: ThisTab = lastInThisTab,
): GameTab {
  const name = gameTabLockName(gameId);
  let free: (() => void) | null = null;
  let stop: AbortController | null = null;
  let answer: ((held: boolean) => void) | null = null;
  let gone = false;
  const settle = (held: boolean) => {
    answer?.(held);
    answer = null;
  };
  const ask = (how: 'if-free' | 'wait' | 'steal'): void => {
    if (locks === undefined) return;
    let mine = false;
    const own = how === 'wait' ? new AbortController() : null;
    stop = own;
    const options =
      own !== null
        ? { signal: own.signal }
        : how === 'steal'
          ? { steal: true }
          : { ifAvailable: true };
    const request = locks.request(name, options, (lock) => {
      if (lock === null) return undefined;
      mine = true;
      stop = null;
      return new Promise<void>((resolve) => {
        free = resolve;
        settle(true);
      });
    });
    thisTab.set(
      name,
      request.catch(() => undefined),
    );
    request.then(
      () => {
        if (!mine && !gone) {
          events.waiting();
          ask('wait');
        }
      },
      () => {
        if (mine && free !== null) {
          // Taken by another tab's "Score here instead".
          free = null;
          events.lost();
        } else if (gone) settle(false);
        else if (how === 'steal') settle(true);
        else if (own === null || !own.signal.aborted) {
          // Refused, not given up: wait, with "Score here instead" offered.
          events.waiting();
        }
      },
    );
  };
  return {
    take() {
      if (locks === undefined || free !== null) return Promise.resolve(true);
      gone = false;
      return new Promise<boolean>((resolve) => {
        answer = resolve;
        const before = thisTab.get(name) ?? Promise.resolve();
        void before.then(() => {
          if (!gone) ask('if-free');
        });
      });
    },
    steal() {
      if (locks === undefined || free !== null) return;
      gone = false;
      stop?.abort();
      ask('steal');
    },
    release() {
      gone = true;
      stop?.abort();
      stop = null;
      free?.();
      free = null;
      settle(false);
    },
  };
}
