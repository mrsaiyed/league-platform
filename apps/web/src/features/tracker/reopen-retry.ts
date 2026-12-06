// A Reopen that met no connection is asked again by itself every 5 seconds until the
// league answers (the review of the two doors, point 7), timed on the controller's own
// steady clock (T-1075), never the window's timer: a test moves that clock and sees it.

/** How often a Reopen that met no connection is asked again by itself. */
export const reopenAgainMs = 5_000;

export type ReopenRetry = {
  /** Runs `run` once after `ms` on the controller's clock; returns a cancel. */
  readonly after: (ms: number, run: () => void) => () => void;
  /** Whether the same Reopen is still on the screen to be asked. */
  readonly stands: () => boolean;
  /** Asks the league to reopen once more. */
  readonly ask: () => void;
  /** The Reopen no longer stands: nothing more is asked. */
  readonly stopped: () => void;
};

/** Asks again every `reopenAgainMs` while the Reopen stands; the function returned stops it. */
export function keepAskingReopen(retry: ReopenRetry): () => void {
  let cancel = (): void => undefined;
  const next = (): void => {
    cancel = retry.after(reopenAgainMs, () => {
      if (!retry.stands()) return retry.stopped();
      retry.ask();
      next();
    });
  };
  next();
  return () => cancel();
}
