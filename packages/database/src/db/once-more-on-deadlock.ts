// T-720: PostgreSQL ends one of two transactions that wait on each other in turn with a
// deadlock (40P01) and rolls it back whole, so running it again is safe and, the other
// having gone ahead, it then gets the plain answer. The lock order (T-719) is meant to
// make that never happen for the commands about a league's owner and an account's
// erasure; this is the net under it. Those actions run here: once more on a deadlock,
// and a second deadlock is answered `changed-at-once` (the screen says "Something changed
// at the same moment. Try again."), never an error page. Any other fault is thrown as is.

/** PostgreSQL's code for a transaction it ended to break a deadlock. */
export const deadlockDetected = '40P01';

/** What a run that met a deadlock twice comes to. */
export type ChangedAtOnce = 'changed-at-once';

/** Whether `thrown`, or a fault it was caused by, is PostgreSQL's deadlock (40P01). */
export function isDeadlock(thrown: unknown): boolean {
  let seen: unknown = thrown;
  for (let depth = 0; depth < 5 && typeof seen === 'object' && seen !== null; depth += 1) {
    if ('code' in seen && seen.code === deadlockDetected) return true;
    seen = 'cause' in seen ? seen.cause : undefined;
  }
  return false;
}

/** Runs `run`, once more if it met a deadlock; a second deadlock is `changed-at-once`. */
export async function onceMoreOnDeadlock<T>(run: () => Promise<T>): Promise<T | ChangedAtOnce> {
  try {
    return await run();
  } catch (thrown) {
    if (!isDeadlock(thrown)) throw thrown;
  }
  try {
    return await run();
  } catch (thrown) {
    if (isDeadlock(thrown)) return 'changed-at-once';
    throw thrown;
  }
}
