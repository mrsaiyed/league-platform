// The worker's retry of a sign-in user's removal (T-695): asked again until removed or
// already gone; a refusal and a throw both settle it to be tried again; ids only.
import { createLogger, memorySink } from '@srleagues/observability';
import { describe, expect, it } from 'vitest';
import {
  runSignInRemovals,
  startSignInRemovals,
  type RemovalAnswer,
  type SignInRemovalWork,
} from './sign-in-removals.ts';

/** One queued removal in memory, settled as 0041's functions settle it. */
function queue(answers: (RemovalAnswer | 'throws')[]) {
  const row = { removalId: 'r-1', userId: 'user-1', attempt: 0, due: true, gone: false };
  const asked: string[] = [];
  const settled: string[] = [];
  const work: SignInRemovalWork = {
    claim: async () => {
      if (row.gone || !row.due) return [];
      row.attempt += 1;
      return [{ removalId: row.removalId, userId: row.userId, attempt: row.attempt }];
    },
    remove: async (userId) => {
      asked.push(userId);
      const next = answers.shift() ?? 'not-removed';
      if (next === 'throws') throw new Error('the service timed out');
      return next;
    },
    settle: async (removalId, removed, code) => {
      settled.push(`${removalId} ${removed ? 'done' : 'again'} ${code}`);
      if (removed) row.gone = true;
    },
  };
  const { sink, lines } = memorySink();
  const logger = createLogger({ sink, now: () => 0, base: { app: 'worker' } });
  return { row, work, asked, settled, logger, lines };
}

describe('the sign-in removals (T-695)', () => {
  it('retried until the service answers removed', async () => {
    const q = queue(['throws', 'not-removed', 'removed']);
    for (let round = 0; round < 4; round++) await runSignInRemovals(q.work, q.logger);
    expect(q.asked).toEqual(['user-1', 'user-1', 'user-1']);
    expect(q.settled).toEqual([
      'r-1 again not_removed',
      'r-1 again not_removed',
      'r-1 done removed',
    ]);
    expect(q.row.gone).toBe(true);
    expect(JSON.stringify(q.lines)).not.toContain('@');
  });

  it('already gone (removed at once by the web) ends it as well', async () => {
    const q = queue(['already-gone']);
    expect(await runSignInRemovals(q.work, q.logger)).toEqual({ removed: 1, again: 0 });
    expect(q.row.gone).toBe(true);
  });

  it('the timer runs a round at start and again after its wait, and stops', async () => {
    const q = queue(['not-removed', 'removed']);
    const waits: (() => void)[] = [];
    const timer = startSignInRemovals({
      work: q.work,
      logger: q.logger,
      everyMs: 60_000,
      after: (_, run) => {
        waits.push(run);
        return () => undefined;
      },
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(q.asked).toHaveLength(1);
    waits[0]?.();
    await timer.stop();
    expect(q.row.gone).toBe(true);
  });
});
