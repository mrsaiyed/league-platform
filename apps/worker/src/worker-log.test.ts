// The worker's log lines hold ids, fixed words and codes, never an error's message (T-86).
import { createLogger, memoryErrorReporter, memorySink } from '@srleagues/observability';
import { describe, expect, it } from 'vitest';
import { jobLogger, queueDatabaseWatch, reportingHandlers } from './worker-log.ts';

function logged() {
  const { sink, lines } = memorySink();
  const logger = createLogger({ sink, now: () => 0, base: { app: 'worker' } });
  return { logger, lines: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>) };
}

describe('queueDatabaseWatch (step 2.209)', () => {
  it('writes one line when the database is lost and one when it is back, not one a look', () => {
    const { logger, lines } = logged();
    const { reporter, reports } = memoryErrorReporter();
    let clock = 1_000;
    const watch = queueDatabaseWatch({ logger, reporter, now: () => clock });
    watch.onPolled(); // all well: nothing to say
    for (let look = 0; look < 30; look += 1) {
      watch.onError(
        new TypeError('connect ECONNREFUSED 203.0.113.9:5432 for someone@example.test'),
      );
      clock += 333; // three looks a second
    }
    watch.onPolled();
    watch.onPolled();
    expect(lines().map(({ level, msg }) => ({ level, msg }))).toEqual([
      { level: 'error', msg: 'worker.queue_lost_database' },
      { level: 'info', msg: 'worker.queue_database_back' },
    ]);
    expect(lines()[0]).toMatchObject({ kind: 'TypeError', errorCode: 'unexpected' });
    expect(lines()[1]).toMatchObject({ lostForMs: 9_990, failedLooks: 30 });
    expect(reports).toHaveLength(1);
    const written = JSON.stringify([lines(), reports]);
    expect(written).not.toContain('example.test');
    expect(written).not.toContain('203.0.113.9');
  });

  it('tells a second loss afresh, with its own count', () => {
    const { logger, lines } = logged();
    const { reporter, reports } = memoryErrorReporter();
    let clock = 0;
    const watch = queueDatabaseWatch({ logger, reporter, now: () => clock });
    watch.onError(new Error('down'));
    clock = 2_000;
    watch.onPolled();
    clock = 5_000;
    watch.onError(new Error('down'));
    watch.onError(new Error('down'));
    clock = 6_500;
    watch.onPolled();
    expect(
      lines().map(({ msg, lostForMs, failedLooks }) => ({ msg, lostForMs, failedLooks })),
    ).toEqual([
      { msg: 'worker.queue_lost_database', lostForMs: undefined, failedLooks: undefined },
      { msg: 'worker.queue_database_back', lostForMs: 2_000, failedLooks: 1 },
      { msg: 'worker.queue_lost_database', lostForMs: undefined, failedLooks: undefined },
      { msg: 'worker.queue_database_back', lostForMs: 1_500, failedLooks: 2 },
    ]);
    expect(reports).toHaveLength(2);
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
