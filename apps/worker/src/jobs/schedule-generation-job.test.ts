// The `schedule.generate` job (step 2.74, T-137): it hands the job's ids to core in a
// transaction for nobody, and refuses ids that cannot be its own. What core does with them,
// a 12-team season, locked games kept and a second run doing nothing, is tested in core
// (start-schedule-generation.test.ts) and on the real stores in packages/database
// (schedule-generation-job.test.ts).
import type { DraftRecord, QueuedJob, SchedulingTx, TransactionRunner } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import {
  BadScheduleGenerationJobError,
  runScheduleGenerationJob,
} from './schedule-generation-job.ts';

const leagueId = '01900000-0000-7000-8000-000000000001';
const seasonId = '01900000-0000-7000-8000-0000000D0001';
const generationId = '01900000-0000-7000-8000-0000001A0001';

const job = (ids: Record<string, string>): QueuedJob => ({
  id: '01900000-0000-7000-8000-0000000000aa',
  type: 'schedule.generate',
  leagueId,
  ids,
  attempt: 1,
});

function world() {
  const opened: { leagueId: string; accountId: string | null }[] = [];
  const asked: string[] = [];
  const transaction: TransactionRunner<SchedulingTx> = async (context, work) => {
    opened.push({ leagueId: context.leagueId, accountId: context.accountId });
    const tx = {
      scheduling: {
        seasonArchived: async () => false,
        findDraft: async (id: string): Promise<DraftRecord | undefined> => {
          asked.push(id);
          return undefined;
        },
      },
    } as unknown as SchedulingTx;
    return work(tx);
  };
  return { opened, asked, handler: runScheduleGenerationJob({ transaction, newId: () => 'x' }) };
}

describe('the schedule.generate job (step 2.74)', () => {
  it("reads the job's season in its league, for nobody", async () => {
    const { opened, asked, handler } = world();
    await handler(job({ seasonId, generationId }));
    expect(opened).toEqual([{ leagueId, accountId: null }]);
    expect(asked).toEqual([seasonId.toLowerCase()]);
  });

  it('refuses ids that are not its own, without trying again', async () => {
    for (const ids of [{}, { seasonId }, { generationId }, { seasonId, generationId: 'week-1' }]) {
      const { opened, handler } = world();
      const error = await handler(job(ids)).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(BadScheduleGenerationJobError);
      expect(error).toMatchObject({ retryable: false, code: 'bad_job_data' });
      expect(opened).toEqual([]);
    }
  });
});
