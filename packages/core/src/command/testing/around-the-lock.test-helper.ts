// T-780 (step 2.230): splits the calls a command made of its stores (written down by
// `recordingTransaction`) at its one T-780 lock, so a test can say what was read before it
// and what after.
import { expect } from 'vitest';

export function aroundTheLock(
  calls: readonly string[],
  lock: string,
): { readonly before: readonly string[]; readonly after: readonly string[] } {
  const at = calls.indexOf(lock);
  expect(at, `${lock} was not taken: ${calls.join(', ')}`).toBeGreaterThanOrEqual(0);
  expect(calls.lastIndexOf(lock), `${lock} was taken twice: ${calls.join(', ')}`).toBe(at);
  return { before: calls.slice(0, at), after: calls.slice(at + 1) };
}
