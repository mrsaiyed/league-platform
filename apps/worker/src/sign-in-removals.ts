// The sign-in users an erasure queued for removal (step 2.133 part 2, T-695). The web asks
// the sign-in service at once; whatever that came to, this asks again: every few minutes
// it claims the due rows and asks the service for each, until it answers removed or
// already gone (a removal done at once makes the retry an "already gone"). A failure,
// a throw included, settles the row to be tried again later by the queue's doubling
// (0041), with a fixed code only. Ids only: no address is ever read or logged (T-86).
// A user a live account is still linked to is not removed (T-699); a settle that fails
// is logged and the round goes on (T-700); each row not removed is warned by its id; and
// with the sign-in settings missing, each round logs how many rows wait (T-702).
import { errorCodeOf } from '@srleagues/core';
import type { Logger } from '@srleagues/observability';

export type RemovalAnswer = 'removed' | 'already-gone' | 'not-removed';

export type SignInRemovalWork = {
  readonly claim: () => Promise<
    readonly {
      readonly removalId: string;
      readonly userId: string;
      readonly attempt: number;
      /** A live account is still linked to the user: never removed (T-699). */
      readonly linked: boolean;
    }[]
  >;
  /**
   * Asks the sign-in service; rejects when the call itself failed. Null when the worker
   * has no sign-in settings: nothing is claimed, and the rows waiting are logged (T-702).
   */
  readonly remove: ((userId: string) => Promise<RemovalAnswer>) | null;
  readonly settle: (removalId: string, removed: boolean, errorCode: string) => Promise<void>;
  /** How many rows wait, due or not. */
  readonly waiting: () => Promise<number>;
};

/** One round: each due removal asked once and settled. */
export async function runSignInRemovals(
  work: SignInRemovalWork,
  logger: Logger,
): Promise<{ readonly removed: number; readonly again: number }> {
  let removed = 0;
  let again = 0;
  const remove = work.remove;
  if (remove === null) {
    const waiting = await work.waiting();
    if (waiting > 0) logger.warn('worker.sign_in_removals_off', { waiting });
    return { removed, again };
  }
  for (const removal of await work.claim()) {
    const { removalId, attempt } = removal;
    let answer: RemovalAnswer = 'not-removed';
    let code = 'not_removed';
    if (removal.linked) {
      code = 'account_linked';
      logger.warn('worker.sign_in_removal_linked', { removalId, attempt });
    } else {
      try {
        answer = await remove(removal.userId);
        if (answer === 'not-removed') {
          logger.warn('worker.sign_in_removal_not_removed', { removalId, attempt });
        }
      } catch (error) {
        logger.warn('worker.sign_in_removal_failed', {
          removalId,
          attempt,
          errorCode: errorCodeOf(error),
        });
      }
    }
    const done = answer !== 'not-removed';
    try {
      await work.settle(removalId, done, done ? 'removed' : code);
    } catch (error) {
      // The row's lease runs out and it is claimed again; the round goes on (T-700).
      logger.warn('worker.sign_in_removal_settle_failed', {
        removalId,
        errorCode: errorCodeOf(error),
      });
      again++;
      continue;
    }
    if (done) removed++;
    else again++;
  }
  if (removed + again > 0) logger.info('worker.sign_in_removals', { removed, again });
  return { removed, again };
}

export type SignInRemovalTimer = { readonly stop: () => Promise<void> };

/** Runs a round at start and every `everyMs`; a round that fails is logged and the next tries again. */
export function startSignInRemovals(deps: {
  readonly work: SignInRemovalWork;
  readonly logger: Logger;
  readonly everyMs: number;
  readonly after?: (ms: number, run: () => void) => () => void;
}): SignInRemovalTimer {
  const after =
    deps.after ??
    ((ms: number, run: () => void) => {
      const handle = setTimeout(run, ms);
      handle.unref();
      return () => clearTimeout(handle);
    });
  let stopped = false;
  let cancel: (() => void) | undefined;
  let inHand: Promise<unknown> = Promise.resolve();
  const tick = () => {
    if (stopped) return;
    inHand = runSignInRemovals(deps.work, deps.logger)
      .catch((error: unknown) => {
        deps.logger.error('worker.sign_in_removals_failed', { errorCode: errorCodeOf(error) });
      })
      .finally(() => {
        if (!stopped) cancel = after(deps.everyMs, tick);
      });
  };
  tick();
  return {
    stop: async () => {
      stopped = true;
      cancel?.();
      await inHand;
    },
  };
}
