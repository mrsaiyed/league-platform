import type { WorkerHealthFigures } from '@srleagues/database';
import { describe, expect, it } from 'vitest';
import { webHealth, workerBeatMaxAgeSeconds } from './health.ts';

const now = () => Date.UTC(2026, 10, 13, 12, 0, 0);
/** A wait that never ends: the database's own answer decides. */
const never = () => new Promise<void>(() => {});
/** The worker's figures with a beat `seconds` old (null: never beat). */
const beatAgo = (seconds: number | null, more: Partial<WorkerHealthFigures> = {}) => ({
  lastBeatAt: seconds === null ? null : new Date(now() - seconds * 1000).toISOString(),
  secondsSinceBeat: seconds,
  waitingJobs: 0,
  oldestWaitingSeconds: null,
  ...more,
});
const fresh = async (): Promise<WorkerHealthFigures> => beatAgo(2);

describe('webHealth', () => {
  it('answers 200 and ok once the app has started and its database answers', async () => {
    const answer = await webHealth({
      started: async () => ({ databaseCheck: async () => true, workerFigures: fresh }),
      now,
      wait: never,
    });
    expect(answer).toEqual({
      httpStatus: 200,
      body: {
        status: 'ok',
        app: 'web',
        checks: { startup: 'ok', database: 'ok', worker: 'ok', signIn: 'open' },
        worker: {
          lastBeatAt: '2026-11-13T11:59:58.000Z',
          secondsSinceBeat: 2,
          waitingJobs: 0,
          oldestWaitingSeconds: null,
        },
        time: '2026-11-13T12:00:00.000Z',
      },
    });
  });

  it('gives the waiting jobs and the oldest one’s age, and stays 200 for them alone', async () => {
    const answer = await webHealth({
      started: async () => ({
        databaseCheck: async () => true,
        workerFigures: async () => beatAgo(5, { waitingJobs: 3, oldestWaitingSeconds: 900 }),
      }),
      now,
      wait: never,
    });
    expect(answer.httpStatus).toBe(200);
    expect(answer.body.worker).toMatchObject({ waitingJobs: 3, oldestWaitingSeconds: 900 });
  });

  it('answers 200 with a beat 60 s old and 503 with one 61 s old or none', async () => {
    expect(workerBeatMaxAgeSeconds).toBe(60);
    const at = (figures: WorkerHealthFigures) =>
      webHealth({
        started: async () => ({
          databaseCheck: async () => true,
          workerFigures: async () => figures,
        }),
        now,
        wait: never,
      });
    const sixty = await at(beatAgo(60));
    expect(sixty.httpStatus).toBe(200);
    for (const late of [beatAgo(61), beatAgo(null), beatAgo(3_600)]) {
      const answer = await at(late);
      expect(answer.httpStatus).toBe(503);
      expect(answer.body.status).toBe('down');
      expect(answer.body.checks).toEqual({
        startup: 'ok',
        database: 'ok',
        worker: 'late',
        signIn: 'open',
      });
      expect(answer.body.worker).toEqual(late);
    }
  });

  it('answers 503 when the worker’s figures cannot be read, fail, or take too long', async () => {
    const readers = [
      async () => null,
      async (): Promise<WorkerHealthFigures | null> => {
        throw new Error('postgres://app:secret-password@db.internal/league');
      },
      () => new Promise<WorkerHealthFigures | null>(() => {}),
      // A database adapter that forgot them is not a pass.
      undefined,
    ];
    for (const workerFigures of readers) {
      const answer = await webHealth({
        started: async () => ({
          databaseCheck: async () => true,
          ...(workerFigures === undefined ? {} : { workerFigures }),
        }),
        now,
        wait: async () => {},
      });
      expect(answer.httpStatus).toBe(503);
      expect(answer.body.checks.worker).toBe('unknown');
      expect(answer.body.worker).toBeNull();
      expect(JSON.stringify(answer)).not.toContain('secret-password');
    }
  });

  it('does not ask for the worker’s figures when the database does not answer', async () => {
    let asked = 0;
    const answer = await webHealth({
      started: async () => ({
        databaseCheck: async () => false,
        workerFigures: async () => {
          asked += 1;
          return beatAgo(1);
        },
      }),
      now,
      wait: never,
    });
    expect(answer.httpStatus).toBe(503);
    expect(answer.body.checks).toMatchObject({ database: 'failed', worker: 'unknown' });
    expect(asked).toBe(0);
  });

  it('says there is no database on the made-up stand-in, and is ok', async () => {
    const answer = await webHealth({
      started: async () => ({ databaseCheck: null, workerFigures: null }),
      now,
    });
    expect(answer.httpStatus).toBe(200);
    expect(answer.body.checks).toEqual({
      startup: 'ok',
      database: 'none',
      worker: 'none',
      signIn: 'open',
    });
    expect(answer.body.worker).toBeNull();
  });

  it('answers 503 and down when the database does not answer, fails, or takes too long', async () => {
    const answers = [
      webHealth({ started: async () => ({ databaseCheck: async () => false }), now, wait: never }),
      webHealth({
        started: async () => ({
          databaseCheck: async () => {
            throw new Error('postgres://app:secret-password@db.internal/league');
          },
        }),
        now,
        wait: never,
      }),
      // A database that hangs: the time limit answers.
      webHealth({
        started: async () => ({ databaseCheck: () => new Promise<boolean>(() => {}) }),
        now,
        wait: async () => {},
      }),
    ];
    for (const answer of await Promise.all(answers)) {
      expect(answer.httpStatus).toBe(503);
      expect(answer.body.status).toBe('down');
      expect(answer.body.checks).toEqual({
        startup: 'ok',
        database: 'failed',
        worker: 'unknown',
        signIn: 'open',
      });
      expect(JSON.stringify(answer)).not.toContain('secret-password');
    }
  });

  it('answers 503 and down when the app could not start, without the reason', async () => {
    const answer = await webHealth({
      started: async () => {
        throw new Error('postgres://app:secret-password@db.internal/league');
      },
      now,
    });
    expect(answer.httpStatus).toBe(503);
    expect(answer.body.status).toBe('down');
    expect(answer.body.checks).toEqual({
      startup: 'failed',
      database: 'failed',
      worker: 'unknown',
      signIn: 'shut',
    });
    expect(JSON.stringify(answer)).not.toContain('secret-password');
  });

  it('answers 503 when started throws at once instead of rejecting', async () => {
    const answer = await webHealth({
      started: () => {
        throw new Error('a setting is missing');
      },
      now,
    });
    expect(answer.httpStatus).toBe(503);
    expect(answer.body.checks.startup).toBe('failed');
  });

  it('still answers "ok" while signing in is shut, and says so (T-577)', async () => {
    const answer = await webHealth({
      started: async () => ({
        databaseCheck: async () => true,
        workerFigures: fresh,
        signInOpen: () => false,
      }),
      now,
      wait: never,
    });
    expect(answer.httpStatus).toBe(200);
    expect(answer.body.status).toBe('ok');
    expect(answer.body.checks).toEqual({
      startup: 'ok',
      database: 'ok',
      worker: 'ok',
      signIn: 'shut',
    });
  });
});
