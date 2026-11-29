// The one outside check of both programs (step 2.209 part 2, T-682, T-684): 200 only when
// the website, its database and the worker are well; four fixed words, never a count, age
// or time.
import type { WorkerHealthFigures } from '@srleagues/database';
import { describe, expect, it } from 'vitest';
import {
  everythingHealth,
  jobWaitMaxSeconds,
  workerBeatMaxAgeSeconds,
} from './everything-health.ts';

/** A wait that never ends: the answers themselves decide. */
const never = () => new Promise<void>(() => {});

const figures = (over: Partial<WorkerHealthFigures> = {}): WorkerHealthFigures => ({
  lastBeatAt: '2026-11-13T11:59:57.000Z',
  secondsSinceBeat: 3,
  waitingJobs: 4,
  oldestWaitingSeconds: 40,
  queueWaitingJobs: 7,
  queueOldestWaitingSeconds: 30,
  ...over,
});

const answerWith = (read: WorkerHealthFigures | null, databaseOk = true) =>
  everythingHealth({
    started: async () => ({
      databaseCheck: async () => databaseOk,
      workerFigures: async () => read,
    }),
    wait: never,
  });

describe('everythingHealth', () => {
  it('answers 200 with four words and no count, age or time when all is well', async () => {
    const answer = await answerWith(figures());
    expect(answer).toEqual({
      httpStatus: 200,
      body: {
        status: 'ok',
        checks: { website: 'ok', database: 'ok', worker: 'ok', jobs: 'ok' },
      },
    });
    const text = JSON.stringify(answer.body);
    for (const figure of ['2026', '"3"', '40', '30', ':4', ':7'])
      expect(text).not.toContain(figure);
  });

  it('is 503 when the beat is over 60 s old or there is none', async () => {
    expect(workerBeatMaxAgeSeconds).toBe(60);
    expect((await answerWith(figures({ secondsSinceBeat: 60 }))).httpStatus).toBe(200);
    for (const secondsSinceBeat of [61, null]) {
      const answer = await answerWith(figures({ secondsSinceBeat }));
      expect(answer.httpStatus).toBe(503);
      expect(answer.body.checks).toEqual({
        website: 'ok',
        database: 'ok',
        worker: 'late',
        jobs: 'ok',
      });
    }
  });

  it('is 503 when a job of the jobs table or of pg-boss has waited over 600 s', async () => {
    expect(jobWaitMaxSeconds).toBe(600);
    for (const over of [{ oldestWaitingSeconds: 600 }, { queueOldestWaitingSeconds: 600 }]) {
      expect((await answerWith(figures(over))).httpStatus).toBe(200);
    }
    for (const over of [
      { oldestWaitingSeconds: 601 },
      // A stuck pg-boss: the jobs table holds nothing, pg-boss's oldest waits.
      { waitingJobs: 0, oldestWaitingSeconds: null, queueOldestWaitingSeconds: 601 },
    ]) {
      const answer = await answerWith(figures(over));
      expect(answer.httpStatus).toBe(503);
      expect(answer.body).toEqual({
        status: 'down',
        checks: { website: 'ok', database: 'ok', worker: 'ok', jobs: 'late' },
      });
    }
  });

  it('is 503 and unknown when the figures cannot be read, fail, hang or are missing', async () => {
    const readers = [
      async () => null,
      async (): Promise<WorkerHealthFigures | null> => {
        throw new Error('postgres://app:secret-password@db.internal/league');
      },
      () => new Promise<WorkerHealthFigures | null>(() => {}),
      undefined,
    ];
    for (const workerFigures of readers) {
      const answer = await everythingHealth({
        started: async () => ({
          databaseCheck: async () => true,
          ...(workerFigures === undefined ? {} : { workerFigures }),
        }),
        wait: async () => {},
      });
      expect(answer.httpStatus).toBe(503);
      expect(answer.body.checks).toMatchObject({ worker: 'unknown', jobs: 'unknown' });
      expect(JSON.stringify(answer)).not.toContain('secret-password');
    }
  });

  it('is 503 when the database does not answer, and does not ask for the figures', async () => {
    let asked = 0;
    const answer = await everythingHealth({
      started: async () => ({
        databaseCheck: async () => false,
        workerFigures: async () => {
          asked += 1;
          return figures();
        },
      }),
      wait: never,
    });
    expect(answer.httpStatus).toBe(503);
    expect(answer.body.checks).toEqual({
      website: 'ok',
      database: 'failed',
      worker: 'unknown',
      jobs: 'unknown',
    });
    expect(asked).toBe(0);
  });

  it('is 503 when the website could not start, without the reason', async () => {
    const answer = await everythingHealth({
      started: async () => {
        throw new Error('postgres://app:secret-password@db.internal/league');
      },
    });
    expect(answer.httpStatus).toBe(503);
    expect(answer.body.checks.website).toBe('failed');
    expect(JSON.stringify(answer)).not.toContain('secret-password');
  });

  it('says none and is 200 on the made-up stand-in, which has no database or worker', async () => {
    const answer = await everythingHealth({
      started: async () => ({ databaseCheck: null, workerFigures: null }),
    });
    expect(answer).toEqual({
      httpStatus: 200,
      body: {
        status: 'ok',
        checks: { website: 'ok', database: 'none', worker: 'none', jobs: 'none' },
      },
    });
  });
});
