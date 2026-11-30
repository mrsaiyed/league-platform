// The nightly timer (step 2.91) with a clock and a timer the test controls, and two
// leagues: one bin.empty job per league each night, then the sign-in store's tidy.
import { createLogger, memorySink } from '@srleagues/observability';
import { describe, expect, it, vi } from 'vitest';
import { nextNightlyRun, runNight, startNightlyTimer, type NightlyWork } from './nightly-timer.ts';

const leagueA = '00000000-0000-4000-8000-00000000000a';
const leagueB = '00000000-0000-4000-8000-00000000000b';

function world(failFor?: string) {
  const queued: string[] = [];
  const tidied: string[] = [];
  const work: NightlyWork = {
    listLeagueIds: async () => [leagueA, leagueB],
    queueBinEmpty: async (leagueId, now) => {
      if (leagueId === failFor) throw new Error('made-up failure');
      // Keyed by the night, as the jobs table's dedupe key is.
      const key = `${leagueId}:${now.toISOString().slice(0, 10)}`;
      if (!queued.includes(key)) queued.push(key);
    },
    tidySessions: async (now) => {
      tidied.push(now.toISOString());
    },
  };
  const { sink, lines } = memorySink();
  const logger = createLogger({ sink, now: () => 0, base: { app: 'worker' } });
  return { work, queued, tidied, logger, lines };
}

describe('the nightly timer', () => {
  it('finds the next run at the set time in UTC, tomorrow once it has passed', () => {
    expect(nextNightlyRun(new Date('2026-06-30T05:00:00Z'), '07:17').toISOString()).toBe(
      '2026-06-30T07:17:00.000Z',
    );
    expect(nextNightlyRun(new Date('2026-06-30T07:17:00Z'), '07:17').toISOString()).toBe(
      '2026-07-01T07:17:00.000Z',
    );
  });

  it('queues one job per league each night and tidies the sign-in store', async () => {
    const w = world();
    let clock = new Date('2026-06-30T05:00:00Z');
    const waits: { ms: number; run: () => void }[] = [];
    const timer = startNightlyTimer({
      at: '07:17',
      work: w.work,
      logger: w.logger,
      now: () => clock,
      after: (ms, run) => {
        waits.push({ ms, run });
        return () => {};
      },
    });
    // It ticks at least once an hour; before the run time it does nothing.
    expect(waits.map((x) => x.ms)).toEqual([60 * 60 * 1000]);
    expect(w.queued).toEqual([]);

    clock = new Date('2026-06-30T07:17:00Z');
    waits[0]?.run();
    await timer.stop();
    expect(w.queued).toEqual([`${leagueA}:2026-06-30`, `${leagueB}:2026-06-30`]);
    expect(w.tidied).toEqual(['2026-06-30T07:17:00.000Z']);
    // The same night again (a restart) queues nothing new.
    await runNight(w.work, w.logger, new Date('2026-06-30T09:00:00Z'));
    expect(w.queued).toHaveLength(2);
  });

  it('goes on with the other leagues and the tidy when one league cannot be queued', async () => {
    const w = world(leagueA);
    const result = await runNight(w.work, w.logger, new Date('2026-06-30T07:17:00Z'));
    expect(result).toEqual({ queued: 1, failed: 1 });
    expect(w.queued).toEqual([`${leagueB}:2026-06-30`]);
    expect(w.tidied).toHaveLength(1);
    expect(w.lines.join('\n')).toContain('worker.nightly_queue_failed');
    expect(w.lines.join('\n')).not.toContain('made-up failure');
  });

  it('runs the night at start when its time has passed, and once only (2.91 review L2)', async () => {
    const w = world();
    let clock = new Date('2026-06-30T09:00:00Z');
    const waits: { ms: number; run: () => void }[] = [];
    const timer = startNightlyTimer({
      at: '07:17',
      work: w.work,
      logger: w.logger,
      now: () => clock,
      after: (ms, run) => {
        waits.push({ ms, run });
        return () => {};
      },
    });
    // Started after 07:17 with nothing run that night: the night runs now.
    await vi.waitFor(() => expect(waits).toHaveLength(1), { timeout: 2000 });
    expect(w.queued).toEqual([`${leagueA}:2026-06-30`, `${leagueB}:2026-06-30`]);
    expect(w.tidied).toEqual(['2026-06-30T09:00:00.000Z']);
    // An hour later, the same night: nothing more.
    clock = new Date('2026-06-30T10:00:00Z');
    waits[0]?.run();
    expect(waits).toHaveLength(2);
    expect(w.tidied).toHaveLength(1);
    // A host that slept through 07:17 the next day ticks late, and still runs the night.
    clock = new Date('2026-07-01T11:40:00Z');
    waits[1]?.run();
    await timer.stop();
    expect(w.queued).toEqual([
      `${leagueA}:2026-06-30`,
      `${leagueB}:2026-06-30`,
      `${leagueA}:2026-07-01`,
      `${leagueB}:2026-07-01`,
    ]);
    expect(w.tidied).toEqual(['2026-06-30T09:00:00.000Z', '2026-07-01T11:40:00.000Z']);
  });
});
