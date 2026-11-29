// The worker's log lines hold ids, fixed words and codes, never an error's message (T-86).
import { createLogger, memoryErrorReporter, memorySink } from '@srleagues/observability';
import { describe, expect, it } from 'vitest';
import { jobLogger, queueDatabaseWatch, reportingHandlers } from './worker-log.ts';

function logged() {
  const { sink, lines } = memorySink();
  const logger = createLogger({ sink, now: () => 0, base: { app: 'worker' } });
  return { logger, lines: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>) };
}

const refused = () =>
  Object.assign(new Error('connect ECONNREFUSED 203.0.113.9:5432 for someone@example.test'), {
    code: 'ECONNREFUSED',
  });

describe('queueDatabaseWatch (step 2.209, record T-654)', () => {
  it('flapping every 500 ms for 10 s gives one lost line and one report; back only after 30 s held', () => {
    const { logger, lines } = logged();
    const { reporter, reports } = memoryErrorReporter();
    let clock = 1_000;
    const watch = queueDatabaseWatch({ logger, reporter, now: () => clock });
    watch.onPolled(); // all well: nothing to say
    for (let tick = 0; tick < 40; tick += 1) {
      if (Math.floor(tick / 2) % 2 === 0) watch.onError(refused());
      else watch.onPolled();
      clock += 250; // down for 500 ms, up for 500 ms, for 10 s
    }
    expect(lines().map(({ msg }) => msg)).toEqual(['worker.queue_lost_database']);
    expect(reports).toHaveLength(1);
    for (let second = 0; second < 29; second += 1) {
      watch.onPolled();
      clock += 1_000;
    }
    expect(lines()).toHaveLength(1); // held 28 s: not yet back
    watch.onPolled();
    clock += 1_000;
    watch.onPolled();
    expect(lines().map(({ level, msg }) => ({ level, msg }))).toEqual([
      { level: 'error', msg: 'worker.queue_lost_database' },
      { level: 'info', msg: 'worker.queue_database_back' },
    ]);
    expect(lines()[0]).toMatchObject({ kind: 'Error', errorCode: 'unexpected' });
    expect(lines()[1]).toMatchObject({ lostForMs: 9_500, failedLooks: 20, flaps: 9 });
    const written = JSON.stringify([lines(), reports]);
    expect(written).not.toContain('example.test');
    expect(written).not.toContain('203.0.113.9');
  });

  it('tells at most one lost line in five minutes; a loss still there when they are up is told then', () => {
    const { logger, lines } = logged();
    const { reporter, reports } = memoryErrorReporter();
    let clock = 0;
    const watch = queueDatabaseWatch({ logger, reporter, now: () => clock });
    watch.onError(refused());
    clock = 1_000;
    watch.onPolled();
    clock = 31_000;
    watch.onPolled(); // back, held 30 s
    clock = 60_000;
    watch.onError(refused()); // lost again inside the five minutes: not told yet
    clock = 299_999;
    watch.onError(refused());
    expect(lines().map(({ msg }) => msg)).toEqual([
      'worker.queue_lost_database',
      'worker.queue_database_back',
    ]);
    clock = 300_000;
    watch.onError(refused()); // five minutes since the last lost line, still lost: told
    clock = 301_000;
    watch.onPolled();
    clock = 331_000;
    watch.onPolled();
    expect(
      lines().map(({ msg, lostForMs, failedLooks }) => ({ msg, lostForMs, failedLooks })),
    ).toEqual([
      { msg: 'worker.queue_lost_database', lostForMs: undefined, failedLooks: undefined },
      { msg: 'worker.queue_database_back', lostForMs: 1_000, failedLooks: 1 },
      { msg: 'worker.queue_lost_database', lostForMs: undefined, failedLooks: undefined },
      { msg: 'worker.queue_database_back', lostForMs: 241_000, failedLooks: 3 },
    ]);
    expect(reports).toHaveLength(2);
  });

  it('a maintenance error is told as itself, not as a lost database, once in five minutes', () => {
    const { logger, lines } = logged();
    const { reporter, reports } = memoryErrorReporter();
    let clock = 0;
    const watch = queueDatabaseWatch({ logger, reporter, now: () => clock });
    const maintenance = () =>
      Object.assign(new Error('relation "pgboss.job" does not exist for "Amina Khan"'), {
        code: '42P01',
      });
    watch.onError(maintenance());
    clock = 60_000;
    watch.onError(maintenance());
    clock = 300_000;
    watch.onError(maintenance());
    watch.onPolled();
    expect(lines().map(({ msg, untold }) => ({ msg, untold }))).toEqual([
      { msg: 'worker.queue_error', untold: 0 },
      { msg: 'worker.queue_error', untold: 1 },
    ]);
    expect(reports).toHaveLength(2);
    expect(reports[0]?.context).toMatchObject({ tags: { what: 'queue_error' } });
    expect(JSON.stringify([lines(), reports])).not.toContain('Amina');
  });

  it('a reporter that throws does not stop the watch or the log', () => {
    const { logger, lines } = logged();
    const throwing = {
      capture: () => {
        throw new Error('reporter down');
      },
    };
    const watch = queueDatabaseWatch({ logger, reporter: throwing, now: () => 0 });
    expect(() => watch.onError(refused())).not.toThrow();
    expect(lines().map(({ msg }) => msg)).toEqual(['worker.queue_lost_database']);
    const log = jobLogger(logger, throwing);
    expect(() =>
      log({ jobId: 'j', type: 't', leagueId: 'l', attempt: 1, outcome: 'failed' }),
    ).not.toThrow();
  });
});

describe("the worker's error reports (step 2.209, the done test)", () => {
  const job = {
    id: '01900000-0000-7000-8000-0000000000f1',
    type: 'email.send',
    leagueId: '01900000-0000-7000-8000-000000000001',
    ids: { invitationId: '01900000-0000-7000-8000-0000000000a1' },
    attempt: 2,
  } as const;

  it('a job that throws reaches the local adapter with no name, address or token, and is thrown on', async () => {
    const { reporter, reports } = memoryErrorReporter();
    const thrown = new Error(
      'send to "Amina Khan" <amina.khan@example.test> refused: token=madeUpToken123 from 198.51.100.4',
    );
    const handlers = reportingHandlers(
      {
        'email.send': () => Promise.reject(thrown),
        'cache.clear': () => Promise.resolve(),
      },
      reporter,
    );
    await expect(handlers['email.send']?.(job)).rejects.toBe(thrown);
    await handlers['cache.clear']?.({ ...job, type: 'cache.clear' });
    expect(reports).toHaveLength(1);
    expect(reports[0]?.context).toMatchObject({
      leagueId: job.leagueId,
      tags: { program: 'worker', jobId: job.id, jobType: 'email.send', attempt: '2' },
    });
    const sent = JSON.stringify(reports);
    for (const secret of [
      'Amina',
      'Khan',
      'amina.khan@example.test',
      'madeUpToken123',
      '198.51.100.4',
    ]) {
      expect(sent).not.toContain(secret);
    }
  });

  it("a reporter that throws never replaces the job's own error", async () => {
    const own = new Error('the job failed');
    const handlers = reportingHandlers(
      { 'email.send': () => Promise.reject(own) },
      {
        capture: () => {
          throw new Error('reporter down');
        },
      },
    );
    await expect(handlers['email.send']?.(job)).rejects.toBe(own);
  });

  it('a job that failed for good is reported once, by its ids and code', () => {
    const { logger } = logged();
    const { reporter, reports } = memoryErrorReporter();
    const log = jobLogger(logger, reporter);
    const line = { jobId: job.id, type: job.type, leagueId: job.leagueId, attempt: 5 };
    log({ ...line, outcome: 'retry', errorCode: 'email_unavailable' });
    log({ ...line, outcome: 'failed', errorCode: 'email_rejected' });
    expect(reports).toEqual([
      expect.objectContaining({
        name: 'JobFailedForGood',
        message: 'job email.send failed for good (email_rejected)',
      }),
    ]);
  });
});

describe('jobLogger', () => {
  const line = {
    jobId: '01900000-0000-7000-8000-0000000000f1',
    type: 'email.send',
    leagueId: '01900000-0000-7000-8000-000000000001',
    attempt: 1,
  } as const;

  it('writes each outcome at its level, with ids and the code only', () => {
    const { logger, lines } = logged();
    const log = jobLogger(logger);
    log({ ...line, outcome: 'done' });
    log({ ...line, attempt: 2, outcome: 'retry', errorCode: 'email_unavailable' });
    log({ ...line, attempt: 5, outcome: 'failed', errorCode: 'email_rejected' });
    expect(
      lines().map(({ level, msg, outcome, errorCode }) => ({ level, msg, outcome, errorCode })),
    ).toEqual([
      { level: 'info', msg: 'worker.job', outcome: 'done', errorCode: undefined },
      { level: 'warn', msg: 'worker.job', outcome: 'retry', errorCode: 'email_unavailable' },
      { level: 'error', msg: 'worker.job', outcome: 'failed', errorCode: 'email_rejected' },
    ]);
    expect(lines()[0]).toMatchObject(line);
  });
});
