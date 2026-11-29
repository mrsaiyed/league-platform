// The worker's retry of a sign-in user's removal (T-695): asked again until removed or
// already gone; a refusal and a throw both settle it to be tried again; ids only. A linked
// user is never removed (T-699), a failing settle does not end the round (T-700), and with
// no sign-in settings each round logs the rows waiting (T-702).
import { createLogger, memorySink } from '@srleagues/observability';
import { describe, expect, it } from 'vitest';
import {
  runSignInRemovals,
  startSignInRemovals,
  type RemovalAnswer,
  type SignInRemovalWork,
} from './sign-in-removals.ts';

/** One queued removal in memory, settled as 0041's functions settle it. */
function queue(answers: (RemovalAnswer | 'throws')[], linked = false) {
  const row = { removalId: 'r-1', userId: 'user-1', attempt: 0, due: true, gone: false, linked };
  const asked: string[] = [];
  const settled: string[] = [];
  const work: SignInRemovalWork = {
    claim: async () => {
      if (row.gone || !row.due) return [];
      row.attempt += 1;
      return [
        { removalId: row.removalId, userId: row.userId, attempt: row.attempt, linked: row.linked },
      ];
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
    waiting: async () => (row.gone ? 0 : 1),
  };
  const { sink, lines } = memorySink();
  const logger = createLogger({ sink, now: () => 0, base: { app: 'worker' } });
  return { row, work, asked, settled, logger, lines };
}

/** The lines logged with this message, read back. */
const logged = (lines: readonly string[], msg: string) =>
  lines
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((line) => line['msg'] === msg);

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

  it('warns each row not removed by its id only, never the user or an address (T-702)', async () => {
    const q = queue(['not-removed']);
    await runSignInRemovals(q.work, q.logger);
    const warned = logged(q.lines, 'worker.sign_in_removal_not_removed');
    expect(warned).toHaveLength(1);
    expect(warned[0]).toMatchObject({ level: 'warn', removalId: 'r-1', attempt: 1 });
    expect(JSON.stringify(q.lines)).not.toContain('user-1');
  });

  it('never removes a user a live account is still linked to, and warns by row id (T-699)', async () => {
    const q = queue(['removed'], true);
    expect(await runSignInRemovals(q.work, q.logger)).toEqual({ removed: 0, again: 1 });
    expect(q.asked).toEqual([]);
    expect(q.settled).toEqual(['r-1 again account_linked']);
    const warned = logged(q.lines, 'worker.sign_in_removal_linked');
    expect(warned).toEqual([expect.objectContaining({ level: 'warn', removalId: 'r-1' })]);
    expect(JSON.stringify(q.lines)).not.toContain('user-1');
  });

  it('a settle that fails is logged and the round goes on to the next row (T-700)', async () => {
    const q = queue([]);
    const rows = ['r-1', 'r-2', 'r-3'];
    const settled: string[] = [];
    const work: SignInRemovalWork = {
      ...q.work,
      claim: async () =>
        rows.map((removalId) => ({
          removalId,
          userId: `u-${removalId}`,
          attempt: 1,
          linked: false,
        })),
      remove: async () => 'removed',
      settle: async (removalId) => {
        if (removalId === 'r-1') throw new Error('the database went away');
        settled.push(removalId);
      },
    };
    expect(await runSignInRemovals(work, q.logger)).toEqual({ removed: 2, again: 1 });
    expect(settled).toEqual(['r-2', 'r-3']);
    const failed = logged(q.lines, 'worker.sign_in_removal_settle_failed');
    expect(failed).toEqual([expect.objectContaining({ level: 'warn', removalId: 'r-1' })]);
  });

  it('with no sign-in settings, claims nothing and logs the rows waiting each round (T-702)', async () => {
    const q = queue([]);
    let claimed = 0;
    const work: SignInRemovalWork = {
      ...q.work,
      remove: null,
      claim: async () => {
        claimed++;
        return [];
      },
    };
    for (let round = 0; round < 3; round++) await runSignInRemovals(work, q.logger);
    expect(claimed).toBe(0);
    const off = logged(q.lines, 'worker.sign_in_removals_off');
    expect(off).toHaveLength(3);
    expect(off[0]).toMatchObject({ level: 'warn', waiting: 1 });
    q.row.gone = true;
    await runSignInRemovals(work, q.logger);
    expect(logged(q.lines, 'worker.sign_in_removals_off')).toHaveLength(3);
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
